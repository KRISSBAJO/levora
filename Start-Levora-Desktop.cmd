@echo off
setlocal
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
set "ELECTRON_RENDERER_URL="
if exist "release\stage-safety\win-unpacked\Levora.exe" (
  start "" "release\stage-safety\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\take-live\win-unpacked\Levora.exe" (
  start "" "release\take-live\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\listen\win-unpacked\Levora.exe" (
  start "" "release\listen\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\live-finder\win-unpacked\Levora.exe" (
  start "" "release\live-finder\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\hymn-book\win-unpacked\Levora.exe" (
  start "" "release\hymn-book\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\hymns\win-unpacked\Levora.exe" (
  start "" "release\hymns\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\ensemble\win-unpacked\Levora.exe" (
  start "" "release\ensemble\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\band-mix\win-unpacked\Levora.exe" (
  start "" "release\band-mix\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\accounts-stage\win-unpacked\Levora.exe" (
  start "" "release\accounts-stage\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\looks\win-unpacked\Levora.exe" (
  start "" "release\looks\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\largeprint\win-unpacked\Levora.exe" (
  start "" "release\largeprint\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\beatlyrics\win-unpacked\Levora.exe" (
  start "" "release\beatlyrics\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\ai\win-unpacked\Levora.exe" (
  start "" "release\ai\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\sampled\win-unpacked\Levora.exe" (
  start "" "release\sampled\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\recorded\win-unpacked\Levora.exe" (
  start "" "release\recorded\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\percussion\win-unpacked\Levora.exe" (
  start "" "release\percussion\win-unpacked\Levora.exe"
  exit /b
)
if exist "release\rehearsal-final\win-unpacked\Levora.exe" (
  start "" "release\rehearsal-final\win-unpacked\Levora.exe"
  exit /b
)
if not exist "node_modules\electron\dist\electron.exe" (
  if exist "release\studio\win-unpacked\Levora.exe" (
    start "" "release\studio\win-unpacked\Levora.exe"
    exit /b
  )
  echo Levora desktop dependencies are missing. Run npm ci first.
  pause
  exit /b 1
)
if not exist "out\main\index.js" (
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
start "" "node_modules\electron\dist\electron.exe" .


