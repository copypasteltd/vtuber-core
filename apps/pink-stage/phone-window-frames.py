"""Capture an explicitly selected scrcpy preview in memory on Windows."""
from pathlib import Path
import argparse
import ctypes
from ctypes import wintypes
import io
import os
import struct
import subprocess
import sys
import time
import threading
from phone_runtime import DEFAULT_TITLE, CREATE_NO_WINDOW, phone_config, select_serial, preview_command

TITLE = os.environ.get('PINK_STAGE_PHONE_WINDOW_TITLE') or DEFAULT_TITLE
ROOT = Path(__file__).resolve().parent
WORKSPACE = ROOT.parent.parent
stop_requested = threading.Event()
user = None
CALLBACK = None


def stop_listener():
    try:
        sys.stdin.buffer.read(1)
    except Exception:
        pass
    stop_requested.set()


def initialize_capture():
    global user, CALLBACK
    if os.name != 'nt':
        raise RuntimeError('Phone window capture requires Windows; browser webcam tracking is available on other platforms')
    user = ctypes.WinDLL('user32', use_last_error=True)
    try:
        user.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        pass
    CALLBACK = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user.EnumWindows.argtypes = [CALLBACK, wintypes.LPARAM]
    user.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user.IsWindowVisible.argtypes = [wintypes.HWND]
    user.IsWindowVisible.restype = wintypes.BOOL
    user.IsIconic.argtypes = [wintypes.HWND]
    user.IsIconic.restype = wintypes.BOOL
    user.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
    user.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
    user.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]
    user.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]


def windows():
    result = []
    @CALLBACK
    def visit(handle, _):
        text = ctypes.create_unicode_buffer(1024)
        user.GetWindowTextW(handle, text, 1024)
        if text.value == TITLE and user.IsWindowVisible(handle):
            result.append(handle)
        return True
    user.EnumWindows(visit, 0)
    return result


def find():
    result = windows()
    if len(result) != 1:
        raise RuntimeError('Phone preview missing or ambiguous; open only one rear preview')
    if user.IsIconic(result[0]):
        raise RuntimeError('Phone preview is minimized; restore it')
    return result[0]


def ensure_preview():
    matches = windows()
    if len(matches) > 1:
        raise RuntimeError('Multiple phone previews found; close duplicates')
    if matches:
        print('phone-window-status: existing-preview', file=sys.stderr, flush=True)
        return None
    config = phone_config()
    # Detached stdio prevents a new ADB server from holding a capture pipe open.
    subprocess.run([config['adb'], 'start-server'], stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, timeout=12,
                   creationflags=CREATE_NO_WINDOW, check=True)
    serial = select_serial(config['adb'], config['serial'])
    env = os.environ.copy()
    env['ADB'] = config['adb']
    if config['server']:
        env['SCRCPY_SERVER_PATH'] = config['server']
    child = subprocess.Popen(preview_command(config, serial), cwd=str(WORKSPACE),
                             env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print('phone-window-status: starting-rear-software', file=sys.stderr, flush=True)
    deadline = time.monotonic() + 12
    try:
        while time.monotonic() < deadline:
            if stop_requested.is_set():
                raise InterruptedError('Phone startup cancelled')
            if child.poll() is not None:
                raise RuntimeError('Phone rear preview failed to start; check USB, camera settings or camera occupancy')
            if len(windows()) == 1:
                return child
            time.sleep(.1)
        raise RuntimeError('Phone rear preview startup timed out')
    except Exception:
        child.terminate()
        child.wait(timeout=4)
        raise


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--auto-start', action='store_true')
    parser.add_argument('--managed', action='store_true')
    parser.add_argument('--preview-only', action='store_true', help='Open the preview without capturing frames')
    args = parser.parse_args(argv)
    owned_preview = None
    frames = 0
    black_frames = 0
    exitcode = 0
    try:
        initialize_capture()
        # Preview-only operation and configuration inspection need no Pillow import.
        if not args.preview_only:
            from PIL import ImageGrab, Image, ImageStat
        if args.managed:
            threading.Thread(target=stop_listener, daemon=True).start()
        if args.auto_start or args.preview_only:
            owned_preview = ensure_preview()
        if args.preview_only:
            if owned_preview:
                owned_preview.wait()
            return 0
        while not stop_requested.is_set():
            started = time.monotonic()
            handle = find()
            window = wintypes.RECT()
            client = wintypes.RECT()
            point = wintypes.POINT(0, 0)
            if not user.GetWindowRect(handle, ctypes.byref(window)) or not user.GetClientRect(handle, ctypes.byref(client)) or not user.ClientToScreen(handle, ctypes.byref(point)):
                raise RuntimeError('Phone preview coordinates unavailable')
            width = client.right - client.left
            height = client.bottom - client.top
            if width < 32 or height < 32 or width > 7680 or height > 4320:
                raise RuntimeError('Invalid phone preview size')
            image = ImageGrab.grab(window=int(handle)).convert('RGB')
            if image.size != (width, height):
                left = max(0, point.x - window.left)
                top = max(0, point.y - window.top)
                image = image.crop((left, top, min(image.width, left + width), min(image.height, top + height)))
            image.thumbnail((640, 640), Image.Resampling.BILINEAR)
            stats = ImageStat.Stat(image.resize((32, 18)))
            black_frames = black_frames + 1 if max(stats.mean) < 2 and max(stats.stddev) < 1 else 0
            if black_frames == 15:
                print('phone-window-status: black-input-restart-software-renderer', file=sys.stderr, flush=True)
            buffer = io.BytesIO()
            image.save(buffer, format='JPEG', quality=82)
            data = buffer.getvalue()
            if len(data) > 1024 * 1024:
                raise RuntimeError('Phone frame exceeds memory limit')
            sys.stdout.buffer.write(struct.pack('>I', len(data)) + data)
            sys.stdout.buffer.flush()
            frames += 1
            if frames == 1:
                print('phone-window-ready', file=sys.stderr, flush=True)
            time.sleep(max(0, .066 - (time.monotonic() - started)))
    except (BrokenPipeError, KeyboardInterrupt, InterruptedError):
        pass
    except Exception as error:
        print('phone-window-error: ' + str(error), file=sys.stderr, flush=True)
        exitcode = 1
    finally:
        if owned_preview and owned_preview.poll() is None:
            for handle in windows():
                user.PostMessageW(handle, 0x0010, 0, 0)
            try:
                owned_preview.wait(timeout=3)
            except subprocess.TimeoutExpired:
                owned_preview.terminate()
                owned_preview.wait(timeout=3)
    return exitcode


if __name__ == '__main__':
    sys.exit(main())
