"""Native Windows release ZIP creation; no third-party packaging dependencies."""
import sys
import zipfile
from pathlib import Path
source = Path(sys.argv[1]).resolve()
output = Path(sys.argv[2]).resolve()
if not source.is_dir() or output.exists():
    raise SystemExit('Source missing or ZIP already exists')
with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for file in sorted(source.rglob('*')):
        if file.is_symlink():
            raise SystemExit('Refusing symlink: ' + file.name)
        if file.is_file():
            archive.write(file, file.relative_to(source.parent).as_posix())
with zipfile.ZipFile(output) as archive:
    if archive.testzip() is not None:
        raise SystemExit('ZIP integrity failed')
print('ZIP integrity verified')
