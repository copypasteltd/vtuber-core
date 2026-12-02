param([switch]$WebOnly)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$node = if ($env:PINK_STAGE_NODE) { $env:PINK_STAGE_NODE } else { 'node' }
& $node -e 'if(Number(process.versions.node.split(".")[0])<24)process.exit(1)'
if ($LASTEXITCODE -ne 0) { throw 'Node.js 24+ is required; add node to PATH or set PINK_STAGE_NODE.' }
if (!$WebOnly) {
    & $node (Join-Path $root 'run-desktop.mjs')
    exit $LASTEXITCODE
}
$state = if ($env:PINK_STAGE_STATE_DIR) { $env:PINK_STAGE_STATE_DIR } else { Join-Path $root 'state' }
New-Item -ItemType Directory -Path $state -Force | Out-Null
$port = if ($env:PINK_STAGE_PORT) { $env:PINK_STAGE_PORT } else { '18765' }
$origin = 'http://127.0.0.1:' + $port
$healthy = $false
try { $healthy = (Invoke-RestMethod -Uri ($origin + '/health') -TimeoutSec 2).app -eq 'Pink Stage' } catch {}
if (!$healthy) {
    $serverScript = '"' + (Join-Path $root 'server.mjs') + '"'
    $child = Start-Process -FilePath $node -ArgumentList @($serverScript) -WorkingDirectory $root -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $state 'server-output.log') -RedirectStandardError (Join-Path $state 'server-error.log')
    for ($i = 0; $i -lt 60; $i++) {
        try { $healthy = (Invoke-RestMethod -Uri ($origin + '/health') -TimeoutSec 1).app -eq 'Pink Stage' } catch {}
        if ($healthy) { break }
        if ($child.HasExited) { throw 'Pink Stage server exited; inspect state/server-error.log.' }
        Start-Sleep -Milliseconds 200
    }
    if (!$healthy) { throw 'Pink Stage server did not become ready.' }
}
$record = Get-Content -LiteralPath (Join-Path $state 'server.json') -Raw | ConvertFrom-Json
Start-Process $record.control
