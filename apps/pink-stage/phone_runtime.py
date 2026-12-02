"""Portable phone preview configuration; importing this module never opens a device."""
from pathlib import Path
import os
import shutil
import subprocess

DEFAULT_TITLE = 'Phone Rear Camera - VTuber Core'
CREATE_NO_WINDOW = 0x08000000 if os.name == 'nt' else 0


def resolve_tool(name, override=None):
    value = override or name
    found = shutil.which(value)
    if found:
        return str(Path(found).resolve())
    candidate = Path(value).expanduser()
    if candidate.is_file():
        return str(candidate.resolve())
    raise RuntimeError(f'{name} not found; install it on PATH or set PINK_STAGE_{name.upper()}')


def phone_config(env=None):
    env = os.environ if env is None else env
    adb = resolve_tool('adb', env.get('PINK_STAGE_ADB') or env.get('ADB'))
    scrcpy = resolve_tool('scrcpy', env.get('PINK_STAGE_SCRCPY'))
    server = env.get('PINK_STAGE_SCRCPY_SERVER') or env.get('SCRCPY_SERVER_PATH')
    if server:
        server = Path(server).expanduser().resolve()
        if not server.is_file():
            raise RuntimeError('scrcpy-server not found; check PINK_STAGE_SCRCPY_SERVER')
    else:
        sibling = Path(scrcpy).parent / 'scrcpy-server'
        server = sibling if sibling.is_file() else None
    return {
        'adb': adb,
        'scrcpy': scrcpy,
        'server': str(server) if server else None,
        'title': env.get('PINK_STAGE_PHONE_WINDOW_TITLE') or DEFAULT_TITLE,
        'serial': (env.get('PINK_STAGE_PHONE_SERIAL') or '').strip(),
        'camera_id': env.get('PINK_STAGE_PHONE_CAMERA_ID') or '0',
        'camera_size': env.get('PINK_STAGE_PHONE_CAMERA_SIZE') or '1280x720',
        'camera_fps': env.get('PINK_STAGE_PHONE_CAMERA_FPS') or '30',
        'video_codec': env.get('PINK_STAGE_PHONE_VIDEO_CODEC') or 'h264',
        'render_driver': env.get('PINK_STAGE_PHONE_RENDER_DRIVER') or 'software',
    }


def select_serial(adb, requested='', run=None):
    run = subprocess.run if run is None else run
    result = run([adb, 'devices'], capture_output=True, text=True,
                 timeout=12, creationflags=CREATE_NO_WINDOW, check=True)
    devices = []
    for line in result.stdout.splitlines():
        fields = line.split()
        if len(fields) >= 2 and fields[1] == 'device':
            devices.append(fields[0])
    if requested:
        if requested not in devices:
            raise RuntimeError('PINK_STAGE_PHONE_SERIAL is offline or unauthorized; connect USB and authorize debugging')
        return requested
    if not devices:
        raise RuntimeError('No authorized ADB device; connect USB and authorize debugging')
    if len(devices) != 1:
        raise RuntimeError('Multiple authorized ADB devices; set PINK_STAGE_PHONE_SERIAL explicitly')
    return devices[0]


def preview_command(config, serial):
    return [config['scrcpy'], '-s', serial, '--video-source=camera',
            '--camera-id=' + config['camera_id'],
            '--camera-size=' + config['camera_size'],
            '--camera-fps=' + config['camera_fps'],
            '--video-codec=' + config['video_codec'],
            '--no-audio', '--no-control',
            '--render-driver=' + config['render_driver'],
            '--window-title=' + config['title'],
            '--window-width=640', '--window-height=360']
