"""Local-only original interactive technical textbook. Python standard library."""
from __future__ import annotations

import argparse
import json
import mimetypes
import sqlite3
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
MODULES = ("architecture", "network", "sql", "algorithms", "os", "security")
PORT = 8786
APP_ID = "visual-tech-lab-v1"
SCHEMA: dict[str, tuple[tuple[str, str], ...]] = {
    "customers": (("id", "INTEGER PRIMARY KEY"), ("name", "TEXT"), ("city", "TEXT")),
    "orders": (("id", "INTEGER PRIMARY KEY"), ("customer_id", "INTEGER"), ("amount", "INTEGER"), ("status", "TEXT"), ("created_at", "TEXT")),
    "products": (("id", "INTEGER PRIMARY KEY"), ("name", "TEXT"), ("price", "INTEGER")),
    "order_items": (("order_id", "INTEGER"), ("product_id", "INTEGER"), ("qty", "INTEGER")),
}


def load_module(module_id: str) -> dict[str, Any]:
    if module_id not in MODULES:
        raise ValueError("Неизвестный модуль")
    return json.loads((ROOT / "content" / f"{module_id}.json").read_text(encoding="utf-8-sig"))


def create_demo_db(dataset: dict[str, list[dict[str, Any]]]) -> sqlite3.Connection:
    connection = sqlite3.connect(":memory:")
    try:
        for table, columns in SCHEMA.items():
            names = [name for name, _ in columns]
            definition = ", ".join(f"{name} {kind}" for name, kind in columns)
            connection.execute(f"CREATE TABLE {table} ({definition})")
            placeholders = ",".join("?" for _ in names)
            connection.executemany(f"INSERT INTO {table} VALUES ({placeholders})",
                                   [tuple(row[n] for n in names) for row in dataset[table]])
        connection.execute("CREATE INDEX idx_orders_customer ON orders(customer_id)")
        connection.commit()
        connection.execute("PRAGMA query_only=ON")
        return connection
    except Exception:
        connection.close()
        raise


def query_demo(query: str, dataset: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
    """Only SQL reads of a fresh synthetic in-memory database; bounded work."""
    if not isinstance(query, str) or not query.strip() or len(query) > 4000:
        raise ValueError("Введите один запрос длиной не более 4000 символов.")
    allowed = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION,
               sqlite3.SQLITE_RECURSIVE}
    def authorizer(action: int, arg1: str | None, arg2: str | None,
                   db: str | None, trigger: str | None) -> int:
        if action not in allowed:
            return sqlite3.SQLITE_DENY
        if action == sqlite3.SQLITE_FUNCTION and (arg2 or "").lower() in {
            "load_extension", "readfile", "writefile", "fts3_tokenizer"
        }:
            return sqlite3.SQLITE_DENY
        if action == sqlite3.SQLITE_READ and arg1 not in SCHEMA:
            return sqlite3.SQLITE_DENY
        return sqlite3.SQLITE_OK
    connection = create_demo_db(dataset)
    try:
        connection.enable_load_extension(False)
        connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 100000)
        connection.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, 16000)
        connection.set_authorizer(authorizer)
        started = time.monotonic()
        connection.set_progress_handler(lambda: int(time.monotonic() - started > 0.6), 500)
        cursor = connection.execute(query)
        columns = [item[0] for item in (cursor.description or [])]
        if not columns:
            raise ValueError("Урок поддерживает только запросы чтения и EXPLAIN.")
        raw = cursor.fetchmany(201)
        def json_value(value: Any) -> Any:
            if isinstance(value, bytes):
                return "<BLOB>"
            return value
        rows = [[json_value(v) for v in row] for row in raw[:200]]
        return {"columns": columns, "rows": rows, "truncated": len(raw) > 200,
                "ms": round((time.monotonic() - started) * 1000, 2)}
    except sqlite3.Error as error:
        raise ValueError(f"SQLite: {error}") from None
    finally:
        connection.close()


class LabHandler(BaseHTTPRequestHandler):
    server_version = "LocalTechLab/1"
    def _send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "img-src 'self' data:; connect-src 'self'; font-src 'self'; "
                         "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self._send(status, body, "application/json; charset=utf-8")

    def _valid_host(self) -> bool:
        port = self.server.server_address[1]
        return self.headers.get("Host") in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def do_GET(self) -> None:
        if not self._valid_host():
            self._json(403, {"error": "Только локальный доступ"})
            return
        path = urlsplit(self.path).path
        if path == "/health":
            self._json(200, {"app": APP_ID})
            return
        if path == "/api/modules":
            modules = []
            for mid in MODULES:
                try:
                    modules.append(load_module(mid))
                except (OSError, ValueError):
                    continue
            self._json(200, modules)
            return
        files = {"/": "index.html", "/index.html": "index.html",
                 "/style.css": "style.css", "/app.js": "app.js"}
        if path not in files:
            self._json(404, {"error": "Страница не найдена"})
            return
        try:
            file = ROOT / files[path]
            content_type = mimetypes.guess_type(str(file))[0] or "application/octet-stream"
            self._send(200, file.read_bytes(), content_type + "; charset=utf-8")
        except OSError:
            self._json(404, {"error": "Файл не найден"})

    def do_POST(self) -> None:
        if not self._valid_host():
            self._json(403, {"error": "Только локальный доступ"})
            return
        origin = self.headers.get("Origin")
        if origin and origin != f"http://{self.headers.get('Host')}":
            self._json(403, {"error": "Запрос из другого сайта запрещён"})
            return
        if urlsplit(self.path).path != "/api/query":
            self._json(404, {"error": "Не найдено"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not (0 < length <= 18000) or self.headers.get_content_type() != "application/json":
                raise ValueError("Неверный формат запроса")
            raw = json.loads(self.rfile.read(length))
            if not isinstance(raw, dict):
                raise ValueError("Неверный формат запроса")
            result = query_demo(raw.get("query"), load_module("sql")["dataset"])
            self._json(200, result)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            self._json(400, {"error": str(exc)})

    def log_message(self, fmt: str, *args: Any) -> None:
        return


def main() -> None:
    parser = argparse.ArgumentParser(description="Локальный технический учебник")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--open", action="store_true", help="Открыть браузер после запуска")
    args = parser.parse_args()
    address = f"http://127.0.0.1:{args.port}/"
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), LabHandler)
    except OSError:
        if args.open:
            try:
                with urllib.request.urlopen(address + "health", timeout=1) as response:
                    if json.loads(response.read()).get("app") == APP_ID:
                        webbrowser.open(address)
                        return
            except (OSError, ValueError):
                pass
        raise
    if args.open:
        webbrowser.open(address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
