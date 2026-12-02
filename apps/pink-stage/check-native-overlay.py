from pathlib import Path
import ctypes
from ctypes import wintypes
import json

user=ctypes.WinDLL('user32',use_last_error=True)
user.FindWindowW.argtypes=[wintypes.LPCWSTR,wintypes.LPCWSTR]
user.FindWindowW.restype=wintypes.HWND
user.GetWindowLongPtrW.argtypes=[wintypes.HWND,ctypes.c_int]
user.GetWindowLongPtrW.restype=ctypes.c_ssize_t
user.IsWindowVisible.argtypes=[wintypes.HWND]
user.IsWindowVisible.restype=wintypes.BOOL
handle=user.FindWindowW(None,'Pink Sakura · Transparent Stage')
if not handle:raise RuntimeError('Pink overlay window not found')
style=user.GetWindowLongPtrW(handle,-20)
result={'native_window_present':True,'visible':bool(user.IsWindowVisible(handle)),'extended_style':hex(style),'topmost':bool(style&8),'mouse_click_through':bool(style&0x20),'no_activate':bool(style&0x08000000),'note':'Native Win32 flags, not merely requested Electron settings; no screen or camera pixels captured'}
print(json.dumps(result))
root=Path(__file__).resolve().parent
(root/'state'/'native-overlay-flags.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
