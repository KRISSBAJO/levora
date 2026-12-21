@echo off
cd /d "%~dp0"
echo Keep this window open while using Levora. Press Ctrl+C to stop.
node node_modules\vite\bin\vite.js --config vite.preview.config.ts --host 127.0.0.1 --open "/#/live-stage"
if errorlevel 1 pause
