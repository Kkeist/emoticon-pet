@echo off
cd /d "%~dp0"
if not exist "node_modules\electron\package.json" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo Preparing Electron runtime...
  node scripts\ensure-electron.js
  if errorlevel 1 (
    echo Failed to prepare Electron runtime.
    pause
    exit /b 1
  )
)
echo Starting emoticon pet...
"node_modules\electron\dist\electron.exe" "%~dp0" --manager
if errorlevel 1 (
  echo App exited with error %errorlevel%.
  pause
)
