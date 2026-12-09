@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0apply-and-restart.ps1"
if errorlevel 1 pause
