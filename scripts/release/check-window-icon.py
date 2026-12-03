"""Read actual Windows window icons and compare them with the shipped ICO."""
import argparse,ctypes,json,hashlib
from ctypes import wintypes as W
from pathlib import Path

def run(pid,icon):
 user=ctypes.WinDLL('user32',use_last_error=True);gdi=ctypes.WinDLL('gdi32',use_last_error=True)
 handle=ctypes.c_void_p;callback=ctypes.WINFUNCTYPE(W.BOOL,W.HWND,W.LPARAM)
 user.EnumWindows.argtypes=[callback,W.LPARAM];user.GetWindowThreadProcessId.argtypes=[W.HWND,ctypes.POINTER(W.DWORD)]
 user.SendMessageW.argtypes=[W.HWND,W.UINT,W.WPARAM,W.LPARAM];user.SendMessageW.restype=ctypes.c_ssize_t
 user.GetClassLongPtrW.argtypes=[W.HWND,ctypes.c_int];user.GetClassLongPtrW.restype=ctypes.c_ssize_t
 user.GetWindowTextW.argtypes=[W.HWND,W.LPWSTR,ctypes.c_int]
 user.LoadImageW.argtypes=[handle,W.LPCWSTR,W.UINT,ctypes.c_int,ctypes.c_int,W.UINT];user.LoadImageW.restype=handle
 user.DestroyIcon.argtypes=[handle]
 gdi.CreateCompatibleDC.argtypes=[handle];gdi.CreateCompatibleDC.restype=handle
 gdi.CreateDIBSection.argtypes=[handle,handle,W.UINT,ctypes.POINTER(handle),handle,W.DWORD];gdi.CreateDIBSection.restype=handle
 gdi.SelectObject.argtypes=[handle,handle];gdi.SelectObject.restype=handle
 gdi.DeleteObject.argtypes=[handle];gdi.DeleteDC.argtypes=[handle]
 user.DrawIconEx.argtypes=[handle,ctypes.c_int,ctypes.c_int,handle,ctypes.c_int,ctypes.c_int,W.UINT,handle,W.UINT]
 class Header(ctypes.Structure):
  _fields_=[('size',W.DWORD),('width',W.LONG),('height',W.LONG),('planes',W.WORD),('bits',W.WORD),('compression',W.DWORD),('sizeImage',W.DWORD),('xppm',W.LONG),('yppm',W.LONG),('used',W.DWORD),('important',W.DWORD)]
 class BitmapInfo(ctypes.Structure):_fields_=[('header',Header),('colors',W.DWORD*3)]
 def pixels(hicon,side):
  info=BitmapInfo();info.header=Header(ctypes.sizeof(Header),side,-side,1,32,0,side*side*4,0,0,0,0)
  dc=gdi.CreateCompatibleDC(None);bits=handle();bitmap=gdi.CreateDIBSection(dc,ctypes.byref(info),0,ctypes.byref(bits),None,0)
  if not dc or not bitmap:raise RuntimeError('Cannot allocate bounded icon surface')
  old=gdi.SelectObject(dc,bitmap)
  try:
   ctypes.memset(bits,0,side*side*4)
   if not user.DrawIconEx(dc,0,0,hicon,side,side,0,None,3):raise RuntimeError('Cannot draw native icon')
   data=ctypes.string_at(bits,side*side*4)
   return bytes(value for i,value in enumerate(data) if i%4!=3)
  finally:gdi.SelectObject(dc,old);gdi.DeleteObject(bitmap);gdi.DeleteDC(dc)
 windows=[]
 @callback
 def each(hwnd,param):
  process=W.DWORD();user.GetWindowThreadProcessId(hwnd,ctypes.byref(process))
  if process.value==pid:
   title=ctypes.create_unicode_buffer(260);user.GetWindowTextW(hwnd,title,260)
   if title.value:windows.append((hwnd,title.value))
  return True
 user.EnumWindows(each,0);results=[]
 for hwnd,title in windows:
  big=user.SendMessageW(hwnd,0x7f,1,0) or user.GetClassLongPtrW(hwnd,-14)
  small=user.SendMessageW(hwnd,0x7f,0,0) or user.SendMessageW(hwnd,0x7f,2,0) or user.GetClassLongPtrW(hwnd,-34)
  if not big and not small:continue
  checks=[]
  for kind,native,side in [('large',big,32),('small',small,16)]:
   if not native:checks.append({'kind':kind,'matched':False,'missing':True});continue
   expected=user.LoadImageW(None,str(icon),1,side,side,0x10)
   if not expected:raise RuntimeError('Cannot load shipped icon')
   try:
    actual=pixels(native,side);wanted=pixels(expected,side)
    checks.append({'kind':kind,'side':side,'matched':actual==wanted,'actualSha256':hashlib.sha256(actual).hexdigest(),'expectedSha256':hashlib.sha256(wanted).hexdigest()})
   finally:user.DestroyIcon(expected)
  results.append({'title':title,'checks':checks})
 relevant=[row for row in results if row['title'] in {'VTuber Core Studio','VTuber Core Overlay'}]
 return {'matched':len(relevant)>=2 and all(all(check['matched'] for check in row['checks']) for row in relevant),'matchingWindows':len(relevant),'windows':results,'scope':'Actual WM_GETICON/class icon pixels; does not capture camera or desktop'}

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--pid',type=int,required=True);parser.add_argument('--icon',type=Path,required=True);args=parser.parse_args()
 result=run(args.pid,args.icon.resolve());print(json.dumps(result));raise SystemExit(0 if result['matched'] else 1)
