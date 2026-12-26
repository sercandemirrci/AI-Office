@echo off
rem Resmi Claude Code ve Codex girisini acar. Parola AI Office'e girilmez.
title AI Office hesaplari
cd /d "%~dp0"
if exist ".araclar\node\node.exe" set "PATH=%~dp0.araclar\node;%PATH%"
if not exist "dist\server\main.js" (
  echo Once kur.cmd dosyasini calistirin.
) else (
  node tools\setup\accounts.js
)
pause
