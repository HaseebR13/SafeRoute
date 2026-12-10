[CmdletBinding()]
param(
    [ValidateSet('sqlite','mysql')][string]$Database = $(if ($env:SAFEROUTE_DB) { $env:SAFEROUTE_DB } else { 'sqlite' }),
    [switch]$Liberty,
    [ValidateRange(1,65535)][int]$Port = $(if ($Liberty) { 5081 } else { 5080 })
)
$ErrorActionPreference = 'Stop'
$project = Join-Path $PSScriptRoot 'backend'
$data = if ($env:SAFEROUTE_DATA_DIR) { [IO.Path]::GetFullPath($env:SAFEROUTE_DATA_DIR) } else { Join-Path $project 'App_Data' }
$previousPassword = $env:SAFEROUTE_ADMIN_PASSWORD
$previousDatabase = $env:SAFEROUTE_DB
$previousData = $env:SAFEROUTE_DATA_DIR
$previousArea = $env:SAFEROUTE_AREA
if ($Liberty) {
    if ($Database -ne 'sqlite') { throw 'The Liberty Market launcher uses a separate SQLite workspace.' }
    $data = Join-Path $data 'LibertyMarket'
}
$python = if ($env:SAFEROUTE_PYTHON) { $env:SAFEROUTE_PYTHON } else { 'python' }
$url = "http://127.0.0.1:$Port"
try {
    $env:SAFEROUTE_DB=$Database
    $env:SAFEROUTE_AREA = if ($Liberty) { 'liberty' } else { 'demo' }
    $env:SAFEROUTE_DATA_DIR=$data
    $running=$null
    try { $running=Invoke-RestMethod "$url/api" -TimeoutSec 2 -ErrorAction Stop } catch { }
    if ($running.project -eq 'SafeRoute' -and $running.version -eq '1.0') {
        if (($running.area -eq 'liberty') -ne [bool]$Liberty) { throw "A different service area is running on port $Port. Choose another port." }
        Write-Host "SafeRoute is already running at $url"
        return
    }
    if ($running.project -eq 'SafeRoute') { throw "An earlier SafeRoute server is using port $Port. Stop it in its terminal with Ctrl+C or choose -Port 5081." }
    $status = & $python (Join-Path $PSScriptRoot 'database/first_start.py') $data
    if ($LASTEXITCODE -ne 0) { throw 'Could not check database access. See the database setup in README.md.' }
    if ($status -eq 'new' -and !$previousPassword) {
        Write-Host 'First start: choose an admin password (12 to 128 characters). Username: admin'
        $secret = Read-Host 'Admin password' -AsSecureString
        $env:SAFEROUTE_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    }
    dotnet build $project -c Release -p:UseAppHost=false --nologo
    if ($LASTEXITCODE -ne 0) { throw 'The application build failed.' }
    Write-Host "Open $url. Database: $Database. Stop with Ctrl+C."
    Push-Location $project
    try {
        dotnet ./bin/Release/net10.0/SafeRoute.Api.dll --urls $url
        if ($LASTEXITCODE -ne 0) { throw 'SafeRoute stopped. See the server output above.' }
    } finally { Pop-Location }
} finally {
    $env:SAFEROUTE_ADMIN_PASSWORD=$previousPassword
    $env:SAFEROUTE_DB=$previousDatabase
    $env:SAFEROUTE_DATA_DIR=$previousData
    $env:SAFEROUTE_AREA=$previousArea
}
