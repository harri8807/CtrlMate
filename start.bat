@echo off
cd /d "%~dp0"
if exist "src-tauri\target\release\ctrlmate.exe" (
  start "" "src-tauri\target\release\ctrlmate.exe"
) else (
  npm run dev
)
