@echo off
rem AI Office kurulumu. Cift tiklanir, yonetici yetkisi istemez.
title AI Office kurulumu
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\setup\install.ps1" %*
set "sonuc=%errorlevel%"
if /i not "%~1"=="-Sessiz" pause
exit /b %sonuc%
