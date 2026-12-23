@echo off
setlocal
set "PHP_EXE=C:\xampp\php\php.exe"
if not exist "%PHP_EXE%" (
  echo PHP was not found at %PHP_EXE%
  echo Edit run_server.bat and set PHP_EXE to your XAMPP php.exe path.
  pause
  exit /b 1
)
cd /d "%~dp0"
echo ResumeLens is starting at http://127.0.0.1:8000/
echo Keep this window open. Press Ctrl+C to stop.
"%PHP_EXE%" -S 127.0.0.1:8000 -t "%~dp0"
