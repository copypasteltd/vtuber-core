$ErrorActionPreference = 'Stop'
$python = if ($env:PINK_STAGE_PYTHON) { $env:PINK_STAGE_PYTHON } else { 'python' }
Write-Host 'Starting phone rear preview. Close the preview to release the camera.'
& $python (Join-Path $PSScriptRoot 'phone-window-frames.py') --preview-only
exit $LASTEXITCODE
