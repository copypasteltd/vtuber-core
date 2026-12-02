$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$count=0
Get-ChildItem -LiteralPath $root -Filter '*.ps1'|ForEach-Object {
 $tokens=$null;$errors=$null
 [void][System.Management.Automation.Language.Parser]::ParseFile($_.FullName,[ref]$tokens,[ref]$errors)
 if($errors.Count -gt 0){throw ('PowerShell parse error in '+$_.Name+': '+$errors[0].Message)}
 $count++
}
Write-Output ('Validated '+$count+' PowerShell launch scripts without execution.')
