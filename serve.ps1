<#
.SYNOPSIS
  Serves the Photo Memo PWA on http://127.0.0.1:<port>/ so the camera API works.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\serve.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 8090
#>
param(
    [int]$Port = 8080,
    [string]$Root = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'

$rootPath = (Resolve-Path -LiteralPath $Root).Path
$serverFile = Join-Path $PSScriptRoot 'tools\PwaServer.java'
if (-not (Test-Path -LiteralPath $serverFile)) {
    throw "Server source not found: $serverFile"
}

$candidates = @()
if ($env:JAVA_HOME) { $candidates += (Join-Path $env:JAVA_HOME 'bin\java.exe') }
$candidates += 'C:\Program Files\Android\Android Studio\jbr\bin\java.exe'

$java = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $java) {
    $command = Get-Command java -ErrorAction SilentlyContinue
    if ($command) { $java = $command.Source }
}

if (-not $java) {
    throw 'Java not found. Install a JDK 17+ or set JAVA_HOME.'
}

Write-Host "Using Java: $java"
Write-Host "Serving:   $rootPath"
Write-Host "Open:      http://127.0.0.1:$Port/  (Ctrl+C to stop)"
Write-Host ''

& $java $serverFile $rootPath $Port
