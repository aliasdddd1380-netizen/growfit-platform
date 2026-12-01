@echo off
setlocal
cd /d "%~dp0"
title GrowFit Automated QA Engine
set "PIP_DISABLE_PIP_VERSION_CHECK=1"
if not exist ".venv\Scripts\python.exe" (
    where py >nul 2>nul
    if not errorlevel 1 (py -3 -m venv .venv) else (python -m venv .venv)
    if errorlevel 1 goto fail
)
set "PY=%~dp0.venv\Scripts\python.exe"
echo [1/3] Checking QA dependencies...
"%PY%" -c "import fastapi,uvicorn,httpx,pytest,playwright" >nul 2>nul
if errorlevel 1 (
  echo Installing only missing QA dependencies...
  "%PY%" -m pip install -r backend\requirements-dev.txt "playwright>=1.50,<2"
  if errorlevel 1 goto fail
)
echo [2/3] Checking local Chromium installation...
"%PY%" -c "import os; from playwright.sync_api import sync_playwright; p=sync_playwright().start(); ok=os.path.exists(p.chromium.executable_path); p.stop(); assert ok" >nul 2>nul
if errorlevel 1 (
  echo Chromium is not installed yet. Installing it once...
  "%PY%" -m playwright install chromium
  if errorlevel 1 goto fail
)
echo [3/3] Running GrowFit browser and API regression scenarios...
"%PY%" tests\qa_engine\run.py
set "RESULT=%ERRORLEVEL%"
echo.
if "%RESULT%"=="0" (
  echo QA completed successfully. Open qa-reports\latest.html
) else (
  echo QA found failures or could not complete. Open qa-reports\latest.html and inspect the log.
)
echo.
pause
exit /b %RESULT%
:fail
echo.
echo QA setup failed. Check the error above and verify internet access.
pause
exit /b 1
