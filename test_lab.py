"""Deterministic checks for original lessons and SQL runtime."""
from __future__ import annotations

import hashlib
import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError

import server


class TestContent(unittest.TestCase):
    def test_six_modules_and_all_steps(self) -> None:
        modules = [server.load_module(mid) for mid in server.MODULES]
        seen = set()
        total, alternate, states = 0, 0, 0
        beginner_lessons = []
        for module in modules:
            self.assertTrue(module["title"])
            for lesson in module["lessons"]:
                total += 1
                key = (module["id"], lesson["id"])
                self.assertNotIn(key, seen)
                seen.add(key)
                self.assertTrue(lesson["goal"])
                self.assertTrue(lesson["explain"])
                quiz = lesson["quiz"]
                self.assertGreaterEqual(len(quiz["options"]), 3)
                self.assertIn(quiz["correct"], range(len(quiz["options"])))
                self.assertTrue(quiz["why"])
                self.assertTrue(lesson.get("sources"))
                if 'beginner' in lesson:
                    beginner_lessons.append(key)
                    self.assertEqual(sum(map(len, lesson['beginner']['steps'])), 7)
                sequence = [lesson["steps"]]
                for variant in lesson.get("scenarios", []):
                    alternate += 1
                    self.assertTrue(variant["label"])
                    sequence.append(variant["steps"])
                for steps in sequence:
                    self.assertGreaterEqual(len(steps), 3, msg=str(key))
                    for step in steps:
                        states += 1
                        self.assertTrue(step["title"] and step["text"], str(key))
                        self.assertGreaterEqual(len(step["nodes"]), 2, str(key))
                        ids = [node["id"] for node in step["nodes"]]
                        self.assertEqual(len(ids),len(set(ids)),str(key))
                        for node in step["nodes"]:
                            self.assertTrue(node["label"])
                            self.assertTrue(0 <= node["x"] <= 100 and 0 <= node["y"] <= 100, str(key))
                        for edge in step.get("edges", []):
                            self.assertIn(edge["from"], ids, str(key))
                            self.assertIn(edge["to"], ids, str(key))
        self.assertEqual(total, 63)
        self.assertEqual(alternate, 35)
        self.assertEqual(states, 322)
        self.assertEqual(beginner_lessons, [('architecture', 'web-request')])
        print(f"Lessons={total}; states={states}; alternate scenarios={alternate}")


    def test_audit_sensitive_examples(self) -> None:
        lessons = {(mid, lesson['id']): lesson
                   for mid in ('architecture', 'security')
                   for lesson in server.load_module(mid)['lessons']}
        queues = lessons['architecture', 'queues']
        self.assertIn('не гарантирует единственность внешнего', queues['explain'])
        self.assertIn('возможны повторные отправки', queues['explain'])
        self.assertIn('атомарная защита эффекта', queues['quiz']['options'][queues['quiz']['correct']])
        gcm = lessons['security', 'symmetric']
        self.assertIn('новый уникальный nonce', gcm['scenarios'][0]['steps'][-1]['text'])
        self.assertIn('контроль replay', gcm['scenarios'][0]['steps'][-1]['text'])
        for lesson_id, name in [('rsa', 'RSA-PSS'), ('postquantum', 'ML-DSA')]:
            scenario = lessons['security', lesson_id]['scenarios'][0]
            self.assertIn(name, scenario['label'])
            self.assertEqual(len(scenario['steps']), 3)
            self.assertTrue(any(node['state'] == 'error' for node in scenario['steps'][-1]['nodes']))
        self.assertIn('ML-KEM Decaps → S',
                      [n['value'] for n in lessons['security', 'postquantum']['steps'][-1]['nodes']])
        for step in (lessons['security', 'hash']['steps'][i] for i in (0, 2)):
            nodes = {n['id']: n for n in step['nodes']}
            expected = hashlib.sha256(nodes['input']['value'].encode('utf-8')).hexdigest()
            self.assertIn(expected, nodes['out']['detail'])
            self.assertTrue(expected.startswith(nodes['out']['value'].rstrip('…')))


class TestSQL(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.sql = server.load_module("sql")

    def test_all_queries(self) -> None:
        count = 0
        for lesson in self.sql["lessons"]:
            if not lesson.get("query"):
                continue
            with self.subTest(lesson=lesson["id"]):
                result = server.query_demo(lesson["query"], self.sql["dataset"])
                count += 1
                if lesson.get("expected"):
                    self.assertEqual(result["columns"], lesson["expected"]["columns"])
                    self.assertEqual(result["rows"], lesson["expected"]["rows"])
                self.assertFalse(result["truncated"])
        self.assertEqual(count, 11)
        print(f"SQL examples executed={count}")

    def test_forbidden_sql(self) -> None:
        for query in ("DROP TABLE customers", "ATTACH DATABASE 'test.db' AS other",
                      "DELETE FROM customers", "SELECT load_extension('invalid')",
                      "SELECT 1; SELECT 2", "PRAGMA writable_schema=ON",
                      "SELECT * FROM sqlite_schema"):
            with self.subTest(query=query), self.assertRaises(ValueError):
                server.query_demo(query, self.sql["dataset"])

    def test_fresh_demo_and_parameters(self) -> None:
        result = server.query_demo("SELECT COUNT(*) AS n FROM customers", self.sql["dataset"])
        self.assertEqual(result["rows"], [[len(self.sql["dataset"]["customers"])]])
        with self.assertRaises(ValueError):
            server.query_demo("x"*4001,self.sql["dataset"])

    def test_http(self) -> None:
        httpd = ThreadingHTTPServer(("127.0.0.1",0),server.LabHandler)
        thread = threading.Thread(target=httpd.serve_forever,daemon=True)
        thread.start()
        address = f"http://127.0.0.1:{httpd.server_address[1]}"
        try:
            for path in ("/", "/style.css", "/app.js", "/health","/api/modules"):
                with urlopen(address+path,timeout=5) as response:
                    self.assertEqual(response.status,200)
                    self.assertTrue(response.read())
            with urlopen(address+"/api/modules",timeout=5) as response:
                self.assertEqual(len(json.loads(response.read())),6)
            req=Request(address+"/api/query",data=b'{"query":"SELECT 1 AS one"}',
                        headers={"Content-Type":"application/json"})
            with urlopen(req,timeout=5) as response:
                self.assertEqual(json.loads(response.read())["rows"],[[1]])
            with self.assertRaises(HTTPError) as err:
                urlopen(Request(address+"/api/query",data=b'{"query":"SELECT 1"}',
                                headers={"Content-Type":"application/json","Origin":"https://example.com"}),timeout=5)
            self.assertEqual(err.exception.code,403)
            with self.assertRaises(HTTPError) as err:
                urlopen(address+"/server.py",timeout=5)
            self.assertEqual(err.exception.code,404)
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
