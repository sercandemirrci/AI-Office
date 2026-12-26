# Masaüstüne AI Office kısayolu koyar. Yönetici yetkisi istemez, Windows açılışına bir şey eklemez.
$ErrorActionPreference = "Stop"
$file = Join-Path ([Environment]::GetFolderPath("Desktop")) "AI Office.lnk"
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($file)
$link.TargetPath = Join-Path $PSScriptRoot "start.cmd"
$link.WorkingDirectory = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$link.IconLocation = (Join-Path $PSScriptRoot "ai-office.ico") + ",0"
$link.Description = "AI Office panelini açar"
$link.Save()
Write-Output "Kısayol hazır: $file"
