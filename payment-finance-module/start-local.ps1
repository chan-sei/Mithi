param(
    [ValidateSet('finance', 'soccer')]
    [string]$Mode = 'finance'
)

$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $PSScriptRoot
$phpPath = 'C:\xampp\php\php.exe'
$npmPath = (Get-Command npm.cmd -ErrorAction Stop).Source

function Test-LocalPort([int]$Port) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $connection = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $connection.AsyncWaitHandle.WaitOne(1000)) { return $false }
        $client.EndConnect($connection)
        return $true
    } catch { return $false }
    finally { $client.Dispose() }
}

if ($Mode -eq 'finance') {
    $backendPort = 18144
    $frontendPort = 5177
    if (-not (Test-LocalPort 3306)) { throw 'Start MySQL in XAMPP before starting the local finance app.' }
    if (-not (Test-Path -LiteralPath $phpPath)) { throw 'XAMPP PHP was not found at C:\xampp\php\php.exe.' }
    if (-not (Test-LocalPort $backendPort)) {
        $env:DB_HOST = '127.0.0.1'
        $env:DB_PORT = '3306'
        $env:DB_NAME = 'mithi_v2_finance'
        $env:DB_USER = 'root'
        # PHP treats "0" as empty, while keeping an explicit override present.
        $env:DB_PASSWORD = '0'
        $env:APP_ENV = 'local'
        $env:MITHI_GCASH_DEMO = '1'
        $sessionPath = 'C:\xampp\tmp'
        if (-not (Test-Path -LiteralPath $sessionPath)) { throw 'XAMPP session directory was not found: C:\xampp\tmp' }
        $phpArgs = @('-d', "session.save_path=$sessionPath", '-S', "127.0.0.1:$backendPort", '-t', 'backend-php')
        Start-Process -FilePath $phpPath -ArgumentList $phpArgs -WorkingDirectory $projectDir -WindowStyle Hidden
    } else {
        Write-Warning 'Port 18144 is already in use. Confirm that it is your local finance backend with demo mode enabled before signing in.'
    }
} else {
    $backendPort = 8000
    $frontendPort = 5176
    if (-not (Test-LocalPort $backendPort)) {
        throw 'The original backend is not running on port 8000. Start it with its existing configuration first.'
    }
}

if (Test-LocalPort $frontendPort) {
    Write-Warning "Port $frontendPort is already in use. No existing process was stopped or replaced."
} else {
    $env:MITHI_BACKEND_URL = "http://127.0.0.1:$backendPort"
    $viteArgs = @('run', 'dev', '--', '--host', 'localhost', '--port', "$frontendPort", '--strictPort', '--bypass-lock')
    Start-Process -FilePath $npmPath -ArgumentList $viteArgs -WorkingDirectory $projectDir -WindowStyle Hidden
}
Write-Output "Opening mode: $Mode"
Write-Output "Frontend: http://localhost:$frontendPort/"
Write-Output "Backend:  http://127.0.0.1:$backendPort/"
Write-Output 'Sign out and sign in after changing databases. This does not merge the data.'
