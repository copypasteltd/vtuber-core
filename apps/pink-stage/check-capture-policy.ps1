$ErrorActionPreference='Continue'
$result=@()
foreach($name in @('graphicsCaptureProgrammatic','graphicsCaptureWithoutBorder','webcam')){
 foreach($hive in @('HKCU:','HKLM:')){
  $path=$hive+'\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\'+$name
  if(Test-Path -LiteralPath $path){$item=Get-ItemProperty -LiteralPath $path;$result+=[pscustomobject]@{scope=$hive;capability=$name;value=$item.Value}}
 }
}
ConvertTo-Json -InputObject @($result) -Compress
