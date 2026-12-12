@echo off
title XiaoXunTong - Campus Activity Workbench
cd /d "%~dp0"
echo.
echo   XiaoXunTong starting...
echo   Open this in your browser:  http://localhost:3210
echo.
echo   Keep this window open. Close it to stop the server.
echo.
node server.js
echo.
echo   Server stopped.
pause
