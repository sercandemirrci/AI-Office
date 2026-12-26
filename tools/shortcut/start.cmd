@echo off
rem Masaustu kisayolunun calistirdigi dosya. Pencere kapaninca AI Office durur.
title AI Office
cd /d "%~dp0..\.."
node dist\server\main.js --open %*
if errorlevel 1 pause
