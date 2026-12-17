@echo off
setlocal
cd /d "%~dp0"
title New Dragon Nest

where node >nul 2>nul
if errorlevel 1 goto no_node

node "%~dp0scripts\launcher.mjs" %*
if errorlevel 1 goto failed
exit /b 0

:no_node
echo.
echo [ERROR] Node.js not found.
echo Install Node.js 20 or newer: https://nodejs.org
echo.
pause
exit /b 1

:failed
echo.
echo [ERROR] Could not start the app. See details above.
pause
exit /b 1
