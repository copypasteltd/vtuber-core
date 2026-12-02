$ErrorActionPreference = 'Stop'
$root = (Resolve-Path $PSScriptRoot).Path
$state = if ($env:PINK_STAGE_STATE_DIR) { $env:PINK_STAGE_STATE_DIR } else { Join-Path $root 'state' }
$electron = Join-Path $root 'node_modules/electron/dist/electron.exe'
if (Test-Path -LiteralPath $electron) {
    $apps = @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.ExecutablePath -eq $electron -and $_.CommandLine -like ('*' + $root + '*') -and $_.CommandLine -notlike '*--type=*' })
    if ($apps.Count -gt 0) {
        Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
        $quitHelper = Start-Process -FilePath $electron -ArgumentList @(('"' + $root + '"'), '--pink-stage-quit') -WorkingDirectory $root -PassThru
        foreach ($item in $apps) { try { Wait-Process -Id $item.ProcessId -Timeout 5 -ErrorAction Stop } catch {} }
        try { Wait-Process -Id $quitHelper.Id -Timeout 3 -ErrorAction Stop } catch {
            $helper = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $quitHelper.Id) -ErrorAction SilentlyContinue
            if ($helper -and $helper.ExecutablePath -eq $electron -and $helper.CommandLine -like '*--pink-stage-quit*') { Stop-Process -Id $quitHelper.Id -ErrorAction SilentlyContinue }
        }
        foreach ($item in $apps) {
            $still = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $item.ProcessId) -ErrorAction SilentlyContinue
            if ($still -and $still.ExecutablePath -eq $electron -and $still.CommandLine -eq $item.CommandLine) { Stop-Process -Id $item.ProcessId -ErrorAction SilentlyContinue }
        }
    }
}
$record = Join-Path $state 'server.json'
if (Test-Path -LiteralPath $record) {
    $server = Get-Content -LiteralPath $record -Raw | ConvertFrom-Json
    $item = Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$server.pid) -ErrorAction SilentlyContinue
    if ($item -and $item.Name -eq 'node.exe' -and $item.CommandLine -like ('*' + (Join-Path $root 'server.mjs') + '*')) {
        try {
            $uri = [uri]$server.url
            if ($uri.Scheme -ne 'http' -or $uri.Host -ne '127.0.0.1') { throw 'Unexpected server address' }
            $key = Get-Content -LiteralPath (Join-Path $state 'access-key.txt') -Raw
            $headers = @{ 'X-Pink-Key' = $key.Trim(); Origin = $server.url }
            Invoke-RestMethod -Uri ($server.url + '/api/shutdown') -Method Post -ContentType 'application/json' -Headers $headers -Body '{}' -TimeoutSec 8 | Out-Null
            Wait-Process -Id $item.ProcessId -Timeout 6 -ErrorAction SilentlyContinue
        } catch {}
        $still = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $item.ProcessId) -ErrorAction SilentlyContinue
        if ($still -and $still.CommandLine -eq $item.CommandLine) { Stop-Process -Id $item.ProcessId -ErrorAction SilentlyContinue }
    }
}
$title = if ($env:PINK_STAGE_PHONE_WINDOW_TITLE) { $env:PINK_STAGE_PHONE_WINDOW_TITLE } else { 'Phone Rear Camera - VTuber Core' }
$streams = @(Get-CimInstance Win32_Process -Filter "Name='scrcpy.exe'" | Where-Object { $_.CommandLine -like ('*--window-title=' + $title + '*') })
foreach ($item in $streams) { try { (Get-Process -Id $item.ProcessId -ErrorAction Stop).CloseMainWindow() | Out-Null } catch {} }
Write-Host 'Stopped this Pink Stage desktop and local server; closed its named rear preview. Settings were kept.'
