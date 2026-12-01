@echo off
setlocal
cd /d "%~dp0"
title GrowFit - Local Server
set "PIP_DISABLE_PIP_VERSION_CHECK=1"
rem Force UTF-8 for every Python child process on Windows (including JSON reads).
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
if not exist ".venv\Scripts\python.exe" (
    where py >nul 2>nul
    if not errorlevel 1 (
        py -3 -m venv .venv
    ) else (
        python -m venv .venv
    )
    if errorlevel 1 goto fail
)
set "PY=%~dp0.venv\Scripts\python.exe"
"%PY%" -c "from importlib.metadata import version; assert version('fastapi')=='0.128.2' and version('uvicorn')=='0.48.0' and version('cryptography')=='46.0.4'" >nul 2>nul
if errorlevel 1 (
    echo Installing GrowFit dependencies - internet is required on first run.
    "%PY%" -m pip install -r backend\requirements.txt
    if errorlevel 1 goto fail
)
"%PY%" source\build.py
if errorlevel 1 goto fail
"%PY%" run_local.py --port 8010 %*
if errorlevel 1 goto fail
exit /b 0
:fail
echo.
echo GrowFit could not start. Check the error above.
echo Check the actual error above. If ports are busy, close unused servers.
pause
exit /b 1
