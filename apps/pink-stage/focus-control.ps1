Add-Type @'
using System;using System.Runtime.InteropServices;public class PinkFocus { [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int cmd); }
'@
$items=Get-Process electron -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowTitle -like 'Pink Stage*'}
foreach($item in $items){[void][PinkFocus]::ShowWindow($item.MainWindowHandle,9);[void][PinkFocus]::SetForegroundWindow($item.MainWindowHandle)}
