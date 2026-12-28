@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\Start-Levora-AI.ps1" -ServerOnly
if errorlevel 1 pause

