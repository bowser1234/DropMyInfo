param([ValidateSet('start', 'stop', 'login')][string]$Action = 'start')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
try {
    $dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
    $dockerExe = if ($dockerCommand) { $dockerCommand.Source } else { $null }
    foreach ($candidate in @("$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe", "$env:ProgramFiles\Docker\Docker\resources\bin\docker.exe")) {
        if (-not $dockerExe -and (Test-Path -LiteralPath $candidate)) { $dockerExe = $candidate }
    }
    if (-not $dockerExe) { throw 'Install Docker Desktop, then run this file again.' }
    $probe = New-Object System.Diagnostics.Process
    $probe.StartInfo.FileName = $dockerExe
    $probe.StartInfo.Arguments = 'info --format {{.ServerVersion}}'
    $probe.StartInfo.UseShellExecute = $false
    $probe.StartInfo.CreateNoWindow = $true
    $probe.StartInfo.RedirectStandardOutput = $true
    $probe.StartInfo.RedirectStandardError = $true
    [void]$probe.Start()
    $probeOutput = $probe.StandardOutput.ReadToEndAsync()
    $probeError = $probe.StandardError.ReadToEndAsync()
    if (-not $probe.WaitForExit(15000)) {
        $probe.Kill()
        $probe.Dispose()
        throw 'Docker engine is not ready. Start Docker Desktop, or restart Windows after installing WSL.'
    }
    $probeExit = $probe.ExitCode
    $probe.Dispose()
    if ($probeExit -ne 0) { throw 'Start Docker Desktop and wait for the engine. Restart Windows if WSL was just installed.' }
    if ($Action -eq 'stop') {
        & $dockerExe compose down
    } elseif ($Action -eq 'login') {
        & $dockerExe compose build
        if ($LASTEXITCODE -ne 0) { throw 'Image build failed.' }
        & $dockerExe compose run --rm web codex -c 'cli_auth_credentials_store="file"' login --device-auth
    } else {
        & $dockerExe compose up -d --build --wait
        if ($LASTEXITCODE -ne 0) { throw 'Container start failed. If port 8000 is occupied, stop the previous server first.' }
        $webPort = if ($env:DROPMYINFO_PORT) { $env:DROPMYINFO_PORT } else { '8000' }
        Start-Process "http://127.0.0.1:$webPort"
        Write-Host 'DropMyInfo is running. You may close this window.'
    }
    if ($LASTEXITCODE -ne 0) { throw 'Docker command failed. See the output above.' }
} catch {
    Write-Host $_ -ForegroundColor Red
    exit 1
}
