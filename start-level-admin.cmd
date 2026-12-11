@echo off
chcp 65001 >nul
node "%~dp0admin\server.cjs"
if errorlevel 1 pause
