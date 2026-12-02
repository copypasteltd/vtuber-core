#!/usr/bin/env python3
"""Bounded, stdlib-only Live2D package I/O. stdout is one JSON manifest.

This performs structural/header validation, not native Cubism execution or licence
verification. It never rewrites references, emits sidecars, or follows symlinks.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import struct
import sys
import unicodedata
import zipfile

MIB = 1024 * 1024
MAX_ZIP_BYTES = 128 * MIB
MAX_TOTAL_BYTES = 256 * MIB
MAX_FILE_BYTES = 128 * MIB
MAX_JSON_BYTES = 4 * MIB
MAX_FILES = 512
MAX_RATIO = 200
MAX_TEXTURE_SIZE = 8192
MAX_RGBA_BYTES = 384 * MIB
MAX_MOTIONS = 256
EXTENSIONS = {'.json', '.moc3', '.png', '.jpg', '.jpeg', '.webp', '.wav', '.mp3', '.ogg', '.txt', '.md', '.license'}
DOC_RE = re.compile(r'^(?:.*[-_. ])?(?:licen[cs]e|copying|copyright|attribution|readme|credits?|notice|third[-_ ]party[-_ ]notices?)(?:$|[-_. ])', re.I)
RESERVED = re.compile(r'^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:[.]|$)', re.I)
HAND_IDS = {'ParamArmRLift', 'ParamArmRPose', 'ParamHandRForm', 'ParamHandRWave'}
HAND_GROUPS = {'HandToChin', 'FingerHeart', 'Wave', 'HandDown'}
STANDARD_IDS = {'ParamAngleX', 'ParamAngleY', 'ParamAngleZ', 'ParamEyeLOpen', 'ParamEyeROpen', 'ParamEyeBallX', 'ParamEyeBallY', 'ParamMouthOpenY', 'ParamMouthForm'}
RUNTIME_JSON_SUFFIXES = ('.model3.json', '.motion3.json', '.exp3.json', '.physics3.json', '.pose3.json', '.cdi3.json', '.userdata3.json')


class PackageError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def fail(code, message):
    raise PackageError(code, message)


def safe_path(value):
    if not isinstance(value, str) or not value or len(value) > 1024:
        fail('invalid_path', 'A resource path must be a nonempty relative path.')
    if any(unicodedata.category(c) in {'Cc', 'Cf', 'Cs'} for c in value):
        fail('invalid_path', 'Control characters are forbidden in resource paths.')
    if value.startswith('/') or any(c in value for c in '\\:%?#<>"|*'):
        fail('invalid_path', 'Absolute, encoded, URL, or platform-special paths are forbidden.')
    parts = value.split('/')
    if len(parts) > 32 or any(not p or p in {'.', '..'} or len(p) > 240 or p[-1] in ' .' or RESERVED.match(p) for p in parts):
        fail('invalid_path', 'Unsafe path components are forbidden.')
    return value


def is_document(name):
    p = PurePosixPath(name)
    return bool(DOC_RE.match(p.name)) and (not p.suffix or p.suffix.lower() in {'.txt', '.md', '.license'})


def check_extension(name):
    if PurePosixPath(name).suffix.lower() not in EXTENSIONS and not is_document(name):
        fail('forbidden_file', 'Package contains a non-runtime or executable file type.')


def check_names(names):
    seen = {}
    for name in names:
        safe_path(name)
        for i in range(1, len(name.split('/')) + 1):
            part = '/'.join(name.split('/')[:i])
            key = part.casefold()
            if key in seen and seen[key] != part:
                fail('path_collision', 'Package paths collide on case-insensitive filesystems.')
            seen[key] = part
    folded = [n.casefold() for n in names]
    if len(folded) != len(set(folded)):
        fail('path_collision', 'Duplicate package file paths are forbidden.')
    files = set(folded)
    if any('/'.join(n.split('/')[:i]).casefold() in files for n in names for i in range(1, len(n.split('/')))):
        fail('path_collision', 'A package file is also used as a directory.')


def check_size(name, size):
    if size < 0 or size > MAX_FILE_BYTES:
        fail('file_limit', 'A package file exceeds the 128 MiB limit.')
    if name.lower().endswith('.json') and size > MAX_JSON_BYTES:
        fail('json_limit', 'A JSON resource exceeds the 4 MiB limit.')


def validate_document(data):
    try:
        text = data.decode('utf-8-sig')
    except UnicodeError:
        fail('invalid_text', 'Documentation must be UTF-8 text.')
    if any((ord(c) < 32 and c not in '\t\r\n') or ord(c) == 127 for c in text):
        fail('invalid_text', 'Documentation contains non-text control characters.')


def json_object(data):
    if len(data) > MAX_JSON_BYTES:
        fail('json_limit', 'A JSON resource exceeds the 4 MiB limit.')
    def pairs(items):
        out = {}
        for key, val in items:
            if key in out:
                fail('invalid_json', 'Duplicate JSON properties are forbidden.')
            out[key] = val
        return out
    def bad_constant(_):
        fail('invalid_json', 'Non-finite JSON numbers are forbidden.')
    try:
        result = json.loads(data.decode('utf-8-sig'), object_pairs_hook=pairs, parse_constant=bad_constant)
    except (ValueError, UnicodeError, RecursionError):
        fail('invalid_json', 'A JSON resource is not valid UTF-8 JSON.')
    if not isinstance(result, dict):
        fail('invalid_json', 'A JSON resource must contain an object.')
    return result


def validate_bytes(name, data):
    check_size(name, len(data))
    check_extension(name)
    if name.lower().endswith('.json'):
        json_object(data)
    elif PurePosixPath(name).suffix.lower() in {'.txt', '.md', '.license'} or is_document(name):
        validate_document(data)


def short_name(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 80 or any(unicodedata.category(c) in {'Cc', 'Cf', 'Cs'} for c in value):
        fail('invalid_name', 'Expression and motion names must be 1-80 control-free characters.')
    return value


def texture_size(data, suffix):
    if suffix == '.png':
        if len(data) < 24 or data[:8] != b'\x89PNG\r\n\x1a\n' or data[12:16] != b'IHDR' or data[8:12] != b'\x00\x00\x00\r':
            fail('invalid_texture', 'Texture has an invalid PNG header.')
        return struct.unpack('>II', data[16:24])
    if suffix in {'.jpg', '.jpeg'}:
        if data[:2] != b'\xff\xd8':
            fail('invalid_texture', 'Texture has an invalid JPEG header.')
        i = 2
        while i < len(data):
            if data[i] != 255:
                fail('invalid_texture', 'Malformed JPEG markers.')
            while i < len(data) and data[i] == 255:
                i += 1
            if i >= len(data):
                break
            marker = data[i]
            i += 1
            if marker in {0xD9, 0xDA}:
                break
            if marker in {0x01, *range(0xD0, 0xD8)}:
                continue
            if i + 2 > len(data):
                break
            size = int.from_bytes(data[i:i + 2], 'big')
            if size < 2 or i + size > len(data):
                break
            if marker in {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF} and size >= 8:
                height, width = struct.unpack('>HH', data[i + 3:i + 7])
                return width, height
            i += size
        fail('invalid_texture', 'JPEG dimensions could not be read.')
    if suffix == '.webp' and len(data) >= 30 and data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        if data[12:16] == b'VP8X':
            return 1 + int.from_bytes(data[24:27], 'little'), 1 + int.from_bytes(data[27:30], 'little')
        if data[12:16] == b'VP8L' and data[20] == 0x2F:
            bits = int.from_bytes(data[21:25], 'little')
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        if data[12:16] == b'VP8 ' and data[23:26] == b'\x9d\x01\x2a':
            return int.from_bytes(data[26:28], 'little') & 0x3FFF, int.from_bytes(data[28:30], 'little') & 0x3FFF
    fail('invalid_texture', 'Texture format or dimensions are unsupported.')


class LocalFiles:
    def __init__(self, root):
        self.root = Path(root).absolute()
        if not self.root.is_dir() or self.root.is_symlink():
            fail('invalid_source', 'Source root must be an existing non-symlink directory.')
        self.data = {}

    def read(self, name):
        safe_path(name)
        if name in self.data:
            return self.data[name]
        current = self.root
        for part in name.split('/'):
            # Do not accept case-insensitive fallback on Windows.
            if not current.is_dir() or part not in os.listdir(current):
                fail('missing_reference', 'A referenced resource is missing (paths are case-sensitive).')
            current = current / part
            info = current.lstat()
            if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400:
                fail('symlink', 'Symlinks and reparse points are forbidden.')
        if not stat.S_ISREG(info.st_mode):
            fail('invalid_source', 'A resource must be a regular file.')
        check_size(name, info.st_size)
        with current.open('rb') as source:
            data = source.read(MAX_FILE_BYTES + 1)
        validate_bytes(name, data)
        self.data[name] = data
        if len(self.data) > MAX_FILES or sum(map(len, self.data.values())) > MAX_TOTAL_BYTES:
            fail('package_limit', 'Package exceeds the file-count or 256 MiB limit.')
        return data


def resource_json(name, data, kind):
    suffixes = {'Physics': '.physics3.json', 'Pose': '.pose3.json', 'DisplayInfo': '.cdi3.json', 'UserData': '.userdata3.json', 'Expression': '.exp3.json', 'Motion': '.motion3.json'}
    if not name.lower().endswith(suffixes[kind]):
        fail('invalid_resource', 'Referenced JSON must use its Cubism resource type suffix.')
    value = json_object(data)
    allowed = {
        'Physics': {'Version', 'Meta', 'PhysicsSettings'},
        'Pose': {'Version', 'FadeInTime', 'Groups'},
        'DisplayInfo': {'Version', 'Parameters', 'ParameterGroups', 'Parts', 'CombinedParameters', 'Drawables'},
        'UserData': {'Version', 'Meta', 'UserData'},
        'Expression': {'Type', 'FadeInTime', 'FadeOutTime', 'Parameters'},
        'Motion': {'Version', 'Meta', 'Curves', 'UserData'},
    }
    if set(value) - allowed[kind]:
        fail('invalid_resource', 'Referenced JSON contains fields outside its Cubism resource schema.')
    if kind == 'Expression':
        if value.get('Type') != 'Live2D Expression' or not isinstance(value.get('Parameters'), list):
            fail('invalid_resource', 'Expression resource must contain its Type and Parameters array.')
        for item in value['Parameters']:
            if not isinstance(item, dict) or set(item) - {'Id', 'Value', 'Blend'} or not isinstance(item.get('Id'), str) or type(item.get('Value')) not in {int, float} or item.get('Blend', 'Add') not in {'Add', 'Multiply', 'Overwrite'}:
                fail('invalid_resource', 'Expression parameter schema is invalid.')
        return value
    if type(value.get('Version')) is not int or value['Version'] != 3:
        fail('invalid_resource', 'Cubism JSON resource must declare Version 3.')
    array_key = {'Physics': 'PhysicsSettings', 'Pose': 'Groups', 'DisplayInfo': 'Parameters', 'UserData': 'UserData', 'Motion': 'Curves'}[kind]
    if not isinstance(value.get(array_key), list):
        fail('invalid_resource', 'Cubism JSON resource is missing its required array.')
    if kind in {'Physics', 'UserData'} and not isinstance(value.get('Meta'), dict):
        fail('invalid_resource', 'Cubism resource is missing Meta.')
    if 'Meta' in value and not isinstance(value['Meta'], dict):
        fail('invalid_resource', 'Cubism Meta must be an object.')
    if kind == 'DisplayInfo':
        for key in ('CombinedParameters', 'Drawables'):
            if key in value and not isinstance(value[key], list):
                fail('invalid_resource', 'DisplayInfo optional entries must be arrays.')
        for key, fields in [('Parameters', {'Id', 'GroupId', 'Name'}), ('ParameterGroups', {'Id', 'GroupId', 'Name'}), ('Parts', {'Id', 'Name'})]:
            if key in value:
                if not isinstance(value[key], list):
                    fail('invalid_resource', 'DisplayInfo entries must be arrays.')
                for item in value[key]:
                    if not isinstance(item, dict) or set(item) - fields or not isinstance(item.get('Id'), str):
                        fail('invalid_resource', 'DisplayInfo entry schema is invalid.')
    return value


def inspect_model(read, entry):
    safe_path(entry)
    if not entry.lower().endswith('.model3.json'):
        fail('invalid_entry', 'Entry must end with .model3.json.')
    model = json_object(read(entry))
    if type(model.get('Version')) is not int or model['Version'] != 3:
        fail('invalid_model', 'The model must use model3 Version 3.')
    allowed = {'Version', 'FileReferences', 'Groups', 'HitAreas', 'Layout'}
    if set(model) - allowed:
        fail('invalid_model', 'Unsupported model3 properties; executable extensions are not allowed.')
    refs = model.get('FileReferences')
    supported = {'Moc', 'Textures', 'Physics', 'Pose', 'DisplayInfo', 'UserData', 'Expressions', 'Motions'}
    if not isinstance(refs, dict) or set(refs) - supported:
        fail('invalid_model', 'FileReferences contains an unsupported property.')
    used = {entry}
    parent = str(PurePosixPath(entry).parent)
    def reference(value, extensions):
        safe_path(value)
        path = value if parent == '.' else parent + '/' + value
        if PurePosixPath(path).suffix.lower() not in extensions:
            fail('invalid_reference', 'A referenced resource has an invalid file type.')
        used.add(path)
        return path, read(path)
    moc, moc_data = reference(refs.get('Moc'), {'.moc3'})
    if len(moc_data) < 5 or moc_data[:4] != b'MOC3' or moc_data[4] not in range(1, 6):
        fail('unsupported_moc', 'MOC3 header must declare supported version 1 through 5.')
    textures = refs.get('Textures')
    if not isinstance(textures, list) or not textures or len(textures) > MAX_FILES:
        fail('invalid_model', 'The model requires a nonempty Textures array.')
    rgba = 0
    texture_paths = set()
    for value in textures:
        path, data = reference(value, {'.png', '.jpg', '.jpeg', '.webp'})
        width, height = texture_size(data, PurePosixPath(path).suffix.lower())
        if min(width, height) <= 0 or max(width, height) > MAX_TEXTURE_SIZE:
            fail('texture_limit', 'Texture dimensions must be between 1 and 8192 pixels.')
        if path not in texture_paths:
            rgba += width * height * 4
            texture_paths.add(path)
    if rgba > MAX_RGBA_BYTES:
        fail('texture_limit', 'Decoded textures exceed the 384 MiB RGBA budget.')
    display = None
    for key in ('Physics', 'Pose', 'DisplayInfo', 'UserData'):
        if key in refs:
            path, data = reference(refs[key], {'.json'})
            parsed = resource_json(path, data, key)
            if key == 'DisplayInfo':
                display = parsed
    expressions = refs.get('Expressions', [])
    if not isinstance(expressions, list) or len(expressions) > 256:
        fail('invalid_model', 'Expressions must be a bounded array.')
    names = []
    for expression in expressions:
        if not isinstance(expression, dict) or set(expression) != {'Name', 'File'}:
            fail('invalid_model', 'Each expression requires only Name and File.')
        name = short_name(expression.get('Name'))
        if name.casefold() in {n.casefold() for n in names}:
            fail('invalid_name', 'Expression names must be unique.')
        names.append(name)
        path, data = reference(expression.get('File'), {'.json'})
        resource_json(path, data, 'Expression')
    motions = refs.get('Motions', {})
    if not isinstance(motions, dict):
        fail('invalid_model', 'Motions must be an object of arrays.')
    motion_summary = []
    count = 0
    for group, items in motions.items():
        short_name(group)
        if not isinstance(items, list):
            fail('invalid_model', 'Motion groups must contain arrays.')
        count += len(items)
        if count > MAX_MOTIONS:
            fail('motion_limit', 'A model may reference at most 256 motions.')
        motion_summary.append({'group': group, 'count': len(items)})
        for motion in items:
            if not isinstance(motion, dict) or set(motion) - {'File', 'Sound', 'FadeInTime', 'FadeOutTime'} or 'File' not in motion:
                fail('invalid_model', 'A motion has unsupported properties or no File.')
            path, data = reference(motion['File'], {'.json'})
            resource_json(path, data, 'Motion')
            if 'Sound' in motion:
                reference(motion['Sound'], {'.wav', '.mp3', '.ogg'})
            for key in ('FadeInTime', 'FadeOutTime'):
                if key in motion and (type(motion[key]) not in {int, float} or not 0 <= motion[key] <= 3600):
                    fail('invalid_model', 'Motion fade times must be finite nonnegative numbers.')
    for key in ('Groups', 'HitAreas'):
        if key in model and not isinstance(model[key], list):
            fail('invalid_model', 'Groups and HitAreas must be arrays.')
    if 'Layout' in model and not isinstance(model['Layout'], dict):
        fail('invalid_model', 'Layout must be an object.')
    check_names(list(used))
    ids = set()
    if display is not None:
        parameters = display.get('Parameters', [])
        if not isinstance(parameters, list):
            fail('invalid_model', 'DisplayInfo Parameters must be an array.')
        ids = {p['Id'] for p in parameters if isinstance(p, dict) and isinstance(p.get('Id'), str)}
    warnings = ['Structural and header checks only; native Cubism playback and licence rights are not verified.']
    if display is None:
        warnings.append('No DisplayInfo parameter inventory; standard tracking compatibility is unknown.')
    elif not STANDARD_IDS.issubset(ids):
        warnings.append('DisplayInfo does not list every standard tracking parameter; some controls may be unavailable.')
    return {'entry': entry, 'name': PurePosixPath(entry).name[:-len('.model3.json')], 'mocVersion': moc_data[4], 'expressions': names, 'motions': motion_summary, 'handGestures': HAND_IDS.issubset(ids) and HAND_GROUPS.issubset({g for g, v in motions.items() if v}), 'warnings': warnings}, used


def manifest_files(manifest, files):
    check_names(list(files))
    if len(files) > MAX_FILES or sum(map(len, files.values())) > MAX_TOTAL_BYTES:
        fail('package_limit', 'Package exceeds the file-count or 256 MiB limit.')
    manifest['files'] = [{'path': n, 'bytes': len(d), 'sha256': hashlib.sha256(d).hexdigest()} for n, d in sorted(files.items())]
    manifest['bytes'] = sum(len(d) for d in files.values())
    if not any(is_document(n) for n in files):
        manifest['warnings'].append('No licence or attribution documentation was included; verify redistribution permission.')
    return manifest


def sibling_documents(local):
    for item in sorted(local.root.iterdir(), key=lambda p: p.name):
        if is_document(item.name):
            local.read(item.name)


def inspect(source):
    source = Path(source).absolute()
    local = LocalFiles(source.parent)
    manifest, _ = inspect_model(local.read, source.name)
    sibling_documents(local)
    return manifest_files(manifest, local.data)


def extra_has_zip64(extra):
    i = 0
    while i < len(extra):
        if i + 4 > len(extra):
            fail('invalid_zip', 'Malformed ZIP extra data.')
        tag, size = struct.unpack('<HH', extra[i:i + 4])
        i += 4
        if i + size > len(extra):
            fail('invalid_zip', 'Malformed ZIP extra data.')
        if tag == 1:
            return True
        i += size
    return False


def archive_files(source):
    source = Path(source)
    if source.is_symlink() or not source.is_file():
        fail('invalid_source', 'ZIP source must be an existing regular file.')
    if source.stat().st_size > MAX_ZIP_BYTES:
        fail('zip_limit', 'ZIP exceeds the 128 MiB limit.')
    with zipfile.ZipFile(source, 'r', allowZip64=False) as archive:
        infos = archive.infolist()
        if len(infos) > MAX_FILES * 2:
            fail('package_limit', 'ZIP contains too many entries.')
        names, info_files = [], []
        total = 0
        for info in infos:
            raw = getattr(info, 'orig_filename', info.filename)
            directory = raw.endswith('/')
            name = raw[:-1] if directory else raw
            safe_path(name)
            if info.flag_bits & (1 | 0x40) or info.compress_type not in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED}:
                fail('unsupported_zip', 'Encrypted or unsupported-compression ZIP entries are forbidden.')
            if info.extract_version >= 45 or extra_has_zip64(info.extra):
                fail('unsupported_zip', 'ZIP64 entries are not supported.')
            mode = (info.external_attr >> 16) & 0xFFFF
            kind = stat.S_IFMT(mode)
            if kind not in {0, stat.S_IFREG, stat.S_IFDIR} or kind == stat.S_IFDIR and not directory:
                fail('symlink', 'Symlink and special-file ZIP entries are forbidden.')
            if directory and info.file_size:
                fail('invalid_zip', 'Directory ZIP entries must be empty.')
            names.append(name)
            if directory:
                continue
            check_extension(name)
            check_size(name, info.file_size)
            if info.file_size > max(1, info.compress_size) * MAX_RATIO:
                fail('compression_ratio', 'ZIP entry exceeds the 200:1 expansion-ratio limit.')
            total += info.file_size
            info_files.append((name, info))
        # Directory/file clashes are also checked, but explicit directory entries may
        # coincide with inferred parents. Never silently merge duplicate entries.
        if len(names) != len(set(n.casefold() for n in names)):
            fail('path_collision', 'Duplicate ZIP paths are forbidden.')
        check_names([name for name, _ in info_files])
        # Include explicit directory spelling in casefold collision checks.
        spellings = {}
        for name in names:
            for i in range(1, len(name.split('/')) + 1):
                p = '/'.join(name.split('/')[:i])
                if p.casefold() in spellings and spellings[p.casefold()] != p:
                    fail('path_collision', 'ZIP directory paths collide by case.')
                spellings[p.casefold()] = p
        if len(info_files) > MAX_FILES or total > MAX_TOTAL_BYTES:
            fail('package_limit', 'ZIP exceeds the file-count or 256 MiB expansion limit.')
        files = {}
        for name, info in info_files:
            with archive.open(info) as stream:
                data = stream.read(min(MAX_FILE_BYTES, MAX_JSON_BYTES if name.lower().endswith('.json') else MAX_FILE_BYTES) + 1)
            if len(data) != info.file_size:
                fail('invalid_zip', 'ZIP entry length does not match its declaration.')
            validate_bytes(name, data)
            files[name] = data
    return files


def unpack(source, output, entry=None):
    output = Path(output).absolute()
    if os.path.lexists(output):
        fail('output_exists', 'Output directory must not already exist.')
    files = archive_files(source)
    candidates = [n for n in files if n.lower().endswith('.model3.json')]
    if entry is not None:
        safe_path(entry)
        if entry not in candidates:
            fail('invalid_entry', 'The explicitly selected entry was not found in the ZIP.')
    elif len(candidates) != 1:
        fail('entry_selection', 'ZIP must contain exactly one model3.json; use --entry to explicitly select an entry when multiple models exist.')
    else:
        entry = candidates[0]
    def read(name):
        if name not in files:
            fail('missing_reference', 'A referenced ZIP resource is missing (paths are case-sensitive).')
        return files[name]
    manifest, _ = inspect_model(read, entry)
    manifest_files(manifest, files)
    created = False
    try:
        output.mkdir()
        created = True
        for name, data in sorted(files.items()):
            destination = output.joinpath(*name.split('/'))
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open('xb') as stream:
                stream.write(data)
    except BaseException:
        if created:
            shutil.rmtree(output)
        raise
    return manifest


def write_zip(files, output, manifest):
    output = Path(output).absolute()
    if os.path.lexists(output):
        fail('output_exists', 'Output ZIP must not already exist.')
    created = False
    try:
        with output.open('xb') as target:
            created = True
            # Stored output is intentional: it cannot create a high-ratio package
            # rejected by our own importer; bytes and relative paths stay exact.
            with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_STORED, allowZip64=False) as archive:
                for name, data in sorted(files.items()):
                    archive.writestr(name, data)
        if output.stat().st_size > MAX_ZIP_BYTES:
            fail('zip_limit', 'Exported ZIP exceeds the 128 MiB package limit.')
    except BaseException:
        if created:
            output.unlink(missing_ok=True)
        raise
    manifest['zip'] = str(output)
    return manifest


def pack_local(source, output):
    source = Path(source).absolute()
    local = LocalFiles(source.parent)
    manifest, _ = inspect_model(local.read, source.name)
    sibling_documents(local)
    manifest_files(manifest, local.data)
    return write_zip(local.data, output, manifest)


def export(source, entry, output):
    local = LocalFiles(source)
    safe_path(entry)
    manifest, used = inspect_model(local.read, entry)
    # A managed root can contain the caller's metadata sidecar. Export runtime
    # resources and documentation only, never app metadata/configuration/secrets.
    for directory, dirs, files in os.walk(local.root, followlinks=False):
        for name in dirs:
            p = Path(directory) / name
            info = p.lstat()
            if p.is_symlink() or getattr(info, 'st_file_attributes', 0) & 0x400:
                fail('symlink', 'Managed roots must not contain symlinks or reparse points.')
        for name in files:
            path = (Path(directory) / name).relative_to(local.root).as_posix()
            safe_path(path)
            if path in used:
                continue
            suffix = PurePosixPath(path).suffix.lower()
            check_extension(path)
            if suffix == '.json' and not path.lower().endswith(RUNTIME_JSON_SUFFIXES):
                continue
            if suffix in {'.txt', '.md', '.license', ''} and not is_document(path):
                continue
            local.read(path)
    manifest_files(manifest, local.data)
    return write_zip(local.data, output, manifest)


class JSONParser(argparse.ArgumentParser):
    def error(self, message):
        fail('arguments', 'Invalid command arguments; see --help.')


def main(argv=None):
    try:
        parser = JSONParser(description=__doc__)
        commands = parser.add_subparsers(dest='command', required=True, parser_class=JSONParser)
        for name in ('unpack', 'inspect', 'pack-local', 'export'):
            command = commands.add_parser(name)
            command.add_argument('--source', required=True, type=Path)
            if name != 'inspect':
                command.add_argument('--output', required=True, type=Path)
            if name in {'unpack', 'export'}:
                command.add_argument('--entry', required=name == 'export')
        args = parser.parse_args(argv)
        if args.command == 'inspect':
            result = inspect(args.source)
        elif args.command == 'unpack':
            result = unpack(args.source, args.output, args.entry)
        elif args.command == 'pack-local':
            result = pack_local(args.source, args.output)
        else:
            result = export(args.source, args.entry, args.output)
        print(json.dumps(result, ensure_ascii=True, separators=(',', ':')))
        return 0
    except PackageError as exc:
        print(json.dumps({'error': {'code': exc.code, 'message': str(exc)}}, ensure_ascii=True, separators=(',', ':')), file=sys.stderr)
    except (OSError, ValueError, zipfile.BadZipFile, zipfile.LargeZipFile, RuntimeError, NotImplementedError, EOFError, OverflowError, RecursionError):
        print(json.dumps({'error': {'code': 'package_io', 'message': 'Package could not be read or written safely.'}}, separators=(',', ':')), file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main())
