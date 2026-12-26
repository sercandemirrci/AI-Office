@echo off
rem Masaustu kisayolunun calistirdigi dosya. Pencere kapaninca AI Office durur.
title AI Office
cd /d "%~dp0..\.."
if exist ".araclar\node\node.exe" set "PATH=%CD%\.araclar\node;%PATH%"
if not exist "dist\server\main.js" (
  echo Once kur.cmd dosyasini calistirin.
  pause
  exit /b 1
)
node dist\server\main.js --open %*
if errorlevel 1 pause
