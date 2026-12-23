@echo off
setlocal
title RP2350 Creator Studio Installer

echo Launching RP2350 Creator Studio Windows Installer...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
set EXITCODE=%ERRORLEVEL%

if %EXITCODE% NEQ 0 (
  echo.
  echo [ERROR] Installation exited with code %EXITCODE%. Check the logs\ folder for details.
  pause
)
exit /b %EXITCODE%
