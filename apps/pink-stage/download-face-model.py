"""Install the pinned local MediaPipe face model, without opening any camera."""
from pathlib import Path
from urllib.request import Request, urlopen
import hashlib
import io
import json
import zipfile

ROOT = Path(__file__).resolve().parent
URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
EXPECTED_BYTES = 3758596
EXPECTED_SHA256 = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'


def validate(data):
    if len(data) != EXPECTED_BYTES or hashlib.sha256(data).hexdigest() != EXPECTED_SHA256:
        raise ValueError('MediaPipe face model size or SHA-256 mismatch')
    if not zipfile.is_zipfile(io.BytesIO(data)):
        raise ValueError('Unexpected MediaPipe model bundle')


def main():
    path = ROOT / 'assets' / 'face_landmarker.task'
    if path.exists():
        validate(path.read_bytes())
        print('Pinned face model already verified.')
        return
    with urlopen(Request(URL, headers={'User-Agent': 'VTuber-Core-Setup'}), timeout=60) as response:
        data = response.read(EXPECTED_BYTES + 1)
    validate(data)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as file:
        file.write(data)
    print(json.dumps({'model': 'face_landmarker', 'bytes': len(data), 'sha256': EXPECTED_SHA256}))


if __name__ == '__main__':
    main()
