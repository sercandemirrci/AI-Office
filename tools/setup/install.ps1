# AI Office'i bu klasöre kurar: ortamı denetler, paketleri indirir, paneli derler.
# Hesaplara bağlanmaz. Var olan .ai-office verisine dokunmaz. -Sessiz soru sormaz ve kısayol eklemez.
param([switch]$Sessiz)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location -LiteralPath $root

function Stop-Setup([string]$Text) {
  Write-Host ""
  Write-Host "Kurulum durdu. $Text" -ForegroundColor Yellow
  exit 1
}
function Invoke-Step([string]$Title, [string[]]$Arguments) {
  Write-Host ""
  Write-Host $Title -ForegroundColor Cyan
  & npm.cmd @Arguments
  if ($LASTEXITCODE -ne 0) { Stop-Setup "Yukarıdaki hatayı düzeltip kur.cmd dosyasını yeniden çalıştırın." }
}

$needed = (Get-Content -Raw -Encoding UTF8 (Join-Path $root "package.json") | ConvertFrom-Json).engines
if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64" -and $env:PROCESSOR_ARCHITEW6432 -ne "AMD64") { Stop-Setup "AI Office yalnızca 64 bit (x64) Windows'ta çalışır." }

$page = "https://nodejs.org/en/download/archive/v$($needed.node)"
if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) { Stop-Setup "Node.js $($needed.node) gerekli. Şu sayfadan Windows x64 kurulumunu (.msi) indirip kurun: $page" }
$node = (& node.exe --version).TrimStart("v")
if ($node -ne $needed.node) { Stop-Setup "Bu bilgisayarda Node.js $node var, AI Office $($needed.node) ile sınandı. Şu sayfadan kurun: $page" }
$npm = (& npm.cmd --version | Out-String).Trim()
if ($npm -ne $needed.npm) { Stop-Setup "npm $($needed.npm) gerekli, kurulu sürüm $npm. Şu komutu çalıştırın: npm.cmd install -g npm@$($needed.npm)" }

# Paketler yenilenirken uygulama açık olmamalı.
foreach ($port in 4747, 4748) {
  $client = New-Object Net.Sockets.TcpClient
  try { $client.Connect("127.0.0.1", $port); $open = $true } catch { $open = $false } finally { $client.Dispose() }
  if ($open -and -not $Sessiz) { Stop-Setup "$port numaralı port kullanılıyor. AI Office açıksa penceresini kapatıp yeniden deneyin." }
}

Invoke-Step "1/2 Paketler indiriliyor..." @("ci", "--ignore-scripts", "--no-audit", "--no-fund")
Invoke-Step "2/2 Panel derleniyor..." @("run", "build")

Write-Host ""
Write-Host "AI Office kuruldu." -ForegroundColor Green
if ($Sessiz) { exit 0 }
if ((Read-Host "Masaüstüne kısayol eklensin mi? (E/H)") -match "^[eE]") { & (Join-Path $root "tools\shortcut\create.ps1") }
Write-Host ""
Write-Host "Denemek için: npm.cmd run start:demo (hesap gerekmez, kota harcamaz)"
Write-Host "Kendi hesabınla kullanmak için: docs\14_Kendi_Hesabinla_Kurulum.md"
