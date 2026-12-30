@echo off
setlocal
pushd "%~dp0.."
if not exist "dist\web\index.html" (
  echo Build the game first with npm run build:web
  pause
  popd
  exit /b 1
)
node scripts\local-live.mjs --choose
if errorlevel 1 pause
popd
endlocal
