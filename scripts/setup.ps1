<#
.SYNOPSIS
Install the local VTuber Core runtime without starting cameras, GUI or recording.
.DESCRIPTION
Requires Node.js 24+, Python 3.12+, and npm or pnpm on PATH.
Default downloads: Electron 45.6.0, MediaPipe tasks-vision 1.2.3, Pillow 12.3.0,
and the SHA-256 pinned face model. ADB and scrcpy are optional external tools.
Use SkipNodeDeps / SkipPythonDeps / SkipFaceModel to reuse an offline installation.
SkipElectron installs JS dependencies but skips the large Electron binary download.
PINK_STAGE_NODE / PINK_STAGE_PYTHON can select executable paths with spaces.
#>
param(
    [switch]$SkipNodeDeps,
    [switch]$SkipPythonDeps,
    [switch]$SkipFaceModel,
    [switch]$SkipElectron,
    [ValidateSet('auto', 'npm', 'pnpm')][string]$PackageManager = 'auto'
)
$ErrorActionPreference = 'Stop'
$node = if ($env:PINK_STAGE_NODE) { $env:PINK_STAGE_NODE } else { 'node' }
$options = @('--package-manager=' + $PackageManager)
if ($SkipNodeDeps) { $options += '--skip-node-deps' }
if ($SkipPythonDeps) { $options += '--skip-python-deps' }
if ($SkipFaceModel) { $options += '--skip-face-model' }
if ($SkipElectron) { $options += '--skip-electron' }
& $node (Join-Path $PSScriptRoot 'setup.mjs') @options
exit $LASTEXITCODE
