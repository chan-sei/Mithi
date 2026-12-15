param(
    [ValidateSet('employee', 'administrator')][string]$Portal = 'employee',
    [int]$Port = 0
)
$ErrorActionPreference = 'Stop'
if ($Port -eq 0) { $Port = if ($Portal -eq 'employee') { 18147 } else { 18148 } }
$projectRoot = Split-Path -Parent $PSScriptRoot
$phpPath = 'C:\xampp\php\php.exe'
if (-not (Test-Path -LiteralPath $phpPath)) { throw 'PHP was not found at C:\xampp\php\php.exe.' }
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { throw "Port $Port is already in use." }
$arguments = @('-S', "127.0.0.1:$Port", '-t', 'staff-portal/front-end', 'staff-portal/back-end/local-router.php')
$previousPortal = $env:MITHI_PORTAL
try {
    $env:MITHI_PORTAL = $Portal
    Start-Process -FilePath $phpPath -ArgumentList $arguments -WorkingDirectory $projectRoot -WindowStyle Hidden | Out-Null
} finally {
    $env:MITHI_PORTAL = $previousPortal
}
Write-Output "$Portal login: http://127.0.0.1:$Port/$Portal-login.php"
