# AI Office'i bu klasöre kurar: Node.js, paketler, panel, masaüstü kısayolu ve hesap girişi.
# Yönetici yetkisi istemez. İndirilenler bu klasörde kalır, var olan .ai-office verisine dokunulmaz.
# -Sessiz yalnızca kurar: soru sormaz, kısayol eklemez, hesaplara bağlanmaz ve paneli açmaz.
param([switch]$Sessiz)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location -LiteralPath $root
$tools = Join-Path $root ".araclar"
# https://nodejs.org/dist/v26.15.1/SHASUMS256.txt dosyasındaki resmî özet. Sürümle birlikte değiştirilir.
$nodeHash = "d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e"

function Stop-Setup([string]$Text) {
  Write-Host ""
  Write-Host "Kurulum durdu. $Text" -ForegroundColor Yellow
  exit 1
}
function Show-Step([string]$Title) {
  Write-Host ""
  Write-Host $Title -ForegroundColor Cyan
}
function Invoke-Npm([string[]]$Arguments) {
  & npm.cmd @Arguments
  if ($LASTEXITCODE -ne 0) { Stop-Setup "Yukarıdaki hatayı düzeltip kur.cmd dosyasını yeniden çalıştırın." }
}
function Test-Node([string]$Folder) {
  $node = if ($Folder) { Join-Path $Folder "node.exe" } else { "node.exe" }
  $npm = if ($Folder) { Join-Path $Folder "npm.cmd" } else { "npm.cmd" }
  if (-not (Get-Command $node -ErrorAction SilentlyContinue) -or -not (Get-Command $npm -ErrorAction SilentlyContinue)) { return $false }
  return (& $node --version) -eq "v$($needed.node)" -and (& $npm --version | Out-String).Trim() -eq $needed.npm
}

$needed = (Get-Content -Raw -Encoding UTF8 (Join-Path $root "package.json") | ConvertFrom-Json).engines
if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64" -and $env:PROCESSOR_ARCHITEW6432 -ne "AMD64") { Stop-Setup "AI Office yalnızca 64 bit (x64) Windows'ta çalışır." }

# Paketler yenilenirken uygulama açık olmamalı.
foreach ($port in 4747, 4748) {
  $client = New-Object Net.Sockets.TcpClient
  try { $client.Connect("127.0.0.1", $port); $open = $true } catch { $open = $false } finally { $client.Dispose() }
  if ($open -and -not $Sessiz) { Stop-Setup "$port numaralı port kullanılıyor. AI Office açıksa penceresini kapatıp yeniden deneyin." }
}

Show-Step "1/4 Node.js $($needed.node) denetleniyor..."
$local = Join-Path $tools "node"
if (Test-Node "") {
  Write-Host "Bilgisayardaki kurulum kullanılacak."
} else {
  if (-not (Test-Node $local)) {
    $name = "node-v$($needed.node)-win-x64"
    $temp = Join-Path $tools "gecici"
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
    New-Item -ItemType Directory -Path $temp | Out-Null
    $zip = Join-Path $temp "node.zip"
    Write-Host "Resmî sayfadan indiriliyor (yaklaşık 40 MB)..."
    $ProgressPreference = "SilentlyContinue"
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    try { Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$($needed.node)/$name.zip" -OutFile $zip } catch { Stop-Setup "Node.js indirilemedi. İnternet bağlantısını denetleyip yeniden deneyin." }
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $nodeHash) { Stop-Setup "İndirilen Node.js dosyası resmî özetle eşleşmedi, kullanılmadı." }
    & (Join-Path $env:SystemRoot "System32\tar.exe") -xf $zip -C $temp
    if ($LASTEXITCODE -ne 0) { Stop-Setup "Node.js dosyası açılamadı." }
    if (Test-Path -LiteralPath $local) { Remove-Item -LiteralPath $local -Recurse -Force }
    Move-Item -LiteralPath (Join-Path $temp $name) -Destination $local
    Remove-Item -LiteralPath $temp -Recurse -Force
    if (-not (Test-Node $local)) { Stop-Setup "İndirilen Node.js çalıştırılamadı." }
  }
  $env:PATH = "$local;$env:PATH"
  Write-Host "Yalnızca bu klasörde kullanılan kopya hazır."
}

Show-Step "2/4 Paketler indiriliyor..."
Invoke-Npm @("ci", "--ignore-scripts", "--no-audit", "--no-fund")
Show-Step "3/4 Panel derleniyor..."
Invoke-Npm @("run", "build")
if ($Sessiz) { Write-Host ""; Write-Host "AI Office kuruldu." -ForegroundColor Green; exit 0 }

& (Join-Path $root "tools\shortcut\create.ps1")
Show-Step "4/4 Hesaplar"
& node.exe (Join-Path $PSScriptRoot "accounts.js")

Write-Host ""
Write-Host "AI Office kuruldu, panel açılıyor. Sonraki açılışlarda masaüstündeki AI Office kısayolunu kullanın." -ForegroundColor Green
Start-Process -FilePath (Join-Path $root "tools\shortcut\start.cmd")
