@echo off
setlocal
cd /d "%~dp0"
where pythonw.exe >nul 2>nul
if errorlevel 1 (
  python server.py --open
) else (
  start "" pythonw.exe "%~dp0server.py" --open
)
