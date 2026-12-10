# Run with PowerShell 7 after building the API in Release.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$project = Join-Path $root 'backend'
$dll = Join-Path $project 'bin/Release/net10.0/SafeRoute.Api.dll'
if (!(Test-Path $dll)) { throw 'Build the API first: dotnet build backend -c Release' }
$data = Join-Path ([IO.Path]::GetTempPath()) ('saferoute-check-' + [guid]::NewGuid())
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()
$base = "http://127.0.0.1:$port"
$password = 'Test-only-' + [guid]::NewGuid().ToString()
$script:passed = 0
$server = $null
function Check($condition, $name) {
    if (!$condition) { throw "FAILED: $name" }
    $script:passed++; Write-Host "PASS: $name"
}
function Start-Server {
    $info = [Diagnostics.ProcessStartInfo]::new('dotnet')
    $info.WorkingDirectory = $project
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.ArgumentList.Add($dll)
    $info.ArgumentList.Add('--urls')
    $info.ArgumentList.Add($base)
    $info.Environment['SAFEROUTE_DATA_DIR'] = $data
    $info.Environment['SAFEROUTE_DB'] = 'sqlite'
    $info.Environment['SAFEROUTE_ADMIN_PASSWORD'] = $password
    $process = [Diagnostics.Process]::Start($info)
    $process | Add-Member -NotePropertyName OutputTask -NotePropertyValue $process.StandardOutput.ReadToEndAsync()
    $process | Add-Member -NotePropertyName ErrorTask -NotePropertyValue $process.StandardError.ReadToEndAsync()
    for ($i = 0; $i -lt 100; $i++) {
        if ($process.HasExited) { throw $process.ErrorTask.GetAwaiter().GetResult() }
        try { $null = Invoke-WebRequest "$base/health" -TimeoutSec 1; return $process } catch { Start-Sleep -Milliseconds 100 }
    }
    $process.Kill($true)
    throw 'API did not become ready.'
}
function Request($path, $session, $body = $null, $header = $true) {
    $args = @{ Uri = "$base$path"; WebSession = $session; SkipHttpErrorCheck = $true }
    if ($null -ne $body) {
        $args.Method = 'POST'; $args.ContentType = 'application/json'; $args.Body = ($body | ConvertTo-Json)
        if ($header) { $args.Headers = @{ 'X-SafeRoute-Request' = '1' } }
    }
    Invoke-WebRequest @args
}
try {
    $server = Start-Server
    $anonymous = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
    Check ((Request '/' $anonymous).Content.Contains('Sign in')) 'browser login page served'
    Check ((Request '/api/recommendations?incidentNode=incident' $anonymous).StatusCode -eq 401) 'anonymous routing rejected'
    Check ((Request '/api/admin/users' $anonymous).StatusCode -eq 401) 'anonymous user list rejected'
    Check ((Request '/api/auth/login' $anonymous @{username='admin';password=$password} $false).StatusCode -eq 400) 'browser write header enforced'
    Check ((Request '/api/auth/login' $anonymous @{username='admin';password='incorrect'}).StatusCode -eq 401) 'incorrect password rejected'
    $admin = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
    $login = Request '/api/auth/login' $admin @{username='admin';password=$password}
    Check ($login.StatusCode -eq 200) 'admin login succeeds'
    Check (($login.Headers['Set-Cookie'] -join '').Contains('httponly')) 'session cookie is HTTP-only'
    Check ((Request '/api/auth/me' $admin).Content.Contains('Admin')) 'authenticated identity returned'
    foreach ($role in @('Dispatcher','Hospital','Driver')) {
        $username = $role.ToLowerInvariant()
        Check ((Request '/api/admin/users' $admin @{username=$username;password=$password;role=$role}).StatusCode -eq 200) "$role account created"
        $user = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
        Check ((Request '/api/auth/login' $user @{username=$username;password=$password}).StatusCode -eq 200) "$role login succeeds"
        Check ((Request '/api/admin/users' $user).StatusCode -eq 403) "$role cannot list accounts"
        Check ((Request '/api/admin/users' $user @{username='intruder';password=$password;role='Admin'}).StatusCode -eq 403) "$role cannot create admin"
        $expected = if ($role -eq 'Dispatcher') { 200 } else { 403 }
        foreach ($path in @('/api/demo','/api/routes?from=depot&to=incident','/api/recommendations?incidentNode=incident')) {
            Check ((Request $path $user).StatusCode -eq $expected) "$role access to $path"
        }
    }
    Check ((Request '/api/admin/users' $admin @{username='ADMIN';password=$password;role='Admin'}).StatusCode -eq 400) 'case-insensitive duplicate rejected'
    Check ((Request '/api/admin/users' $admin @{username='weak';password='short';role='Driver'}).StatusCode -eq 400) 'short password rejected'
    Check ((Request '/api/admin/users' $admin @{username='invalid';password=$password;role='SuperUser'}).StatusCode -eq 400) 'unknown role rejected'
    Check (!(Request '/api/admin/users' $admin).Content.Contains('passwordHash')) 'API never returns password hashes'
    $stored = @(& python -c "import sqlite3,sys; print(*[r[0] for r in sqlite3.connect(sys.argv[1]).execute('SELECT hash_value FROM accounts')], sep=chr(10))" (Join-Path $data 'saferoute.db'))
    Check ($stored.Count -eq 4 -and !($stored -contains $password)) 'stored accounts contain no plaintext passwords'
    Check (@($stored | Select-Object -Unique).Count -eq 4) 'same password receives distinct salted hashes'
    $recommendation = (Request '/api/recommendations?incidentNode=incident' $admin).Content | ConvertFrom-Json
    Check ($recommendation.ambulanceId -eq 'AMB-01' -and $recommendation.hospitalId -eq 'H-02') 'protected routing still returns expected recommendation'
    $server.Kill($true); $server.WaitForExit(); $server.Dispose()
    $server = Start-Server
    $dispatcher = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
    Check ((Request '/api/auth/login' $dispatcher @{username='dispatcher';password=$password}).StatusCode -eq 200) 'created account survives restart'
    Check ((Request '/api/auth/me' $admin).StatusCode -eq 200) 'session key survives restart'
    Check ((Request '/api/auth/logout' $admin @{}).StatusCode -eq 204) 'logout succeeds'
    Check ((Request '/api/auth/me' $admin).StatusCode -eq 401) 'logged-out browser loses access'
    $last = $null
    for ($i = 0; $i -lt 11; $i++) { $last = Request '/api/auth/login' $anonymous @{username='admin';password='incorrect'} }
    Check ($last.StatusCode -eq 429) 'repeated login attempts are limited'
    Write-Host "`n$script:passed access checks passed."
} catch {
    if ($server) {
        if (!$server.HasExited) { $server.Kill($true); $server.WaitForExit() }
        Write-Host $server.OutputTask.GetAwaiter().GetResult()
        Write-Host $server.ErrorTask.GetAwaiter().GetResult()
    }
    throw
} finally {
    if ($server -and !$server.HasExited) { $server.Kill($true); $server.WaitForExit() }
    if ($server) { $server.Dispose() }
}
