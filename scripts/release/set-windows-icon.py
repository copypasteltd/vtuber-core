"""Replace only a staged VTuber Core.exe's icon resources, using Windows APIs.
No Pillow/SDK required. A signed input is deliberately refused, never silently stripped.
The original remains untouched until native readback and non-icon resource checks pass.
"""
import argparse
import contextlib
import ctypes
from ctypes import wintypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import sys
import tempfile


def check(condition, message):
    if not condition:
        raise ValueError(message)


def parse_ico(data):
    check(len(data) >= 6, "Truncated ICO header")
    reserved, kind, count = struct.unpack_from("<HHH", data)
    check(reserved == 0 and kind == 1 and 1 <= count <= 32, "Invalid ICO header/type/count")
    end = 6 + count * 16
    check(len(data) >= end, "Truncated ICO directory")
    frames, ranges = [], []
    for index in range(count):
        at = 6 + index * 16
        w, h, colors, reserved, planes, bits, size, offset = struct.unpack_from("<BBBBHHII", data, at)
        w, h = w or 256, h or 256
        check(16 <= w <= 256 and w == h, "ICO frames must be square, 16..256 pixels")
        check(reserved == 0 and planes in (0, 1) and bits in (0, 1, 4, 8, 16, 24, 32), "Invalid ICO reserved/planes/bits")
        check(size > 0 and offset >= end and offset + size <= len(data), "Invalid ICO payload range")
        check(not any(offset < b and offset + size > a for a, b in ranges), "Overlapping ICO payload ranges")
        ranges.append((offset, offset + size))
        payload = data[offset:offset + size]
        if payload.startswith(b"\x89PNG\r\n\x1a\n"):
            check(len(payload) >= 33 and payload[8:16] == b"\0\0\0\rIHDR", "Invalid PNG IHDR")
            check(struct.unpack_from(">II", payload, 16) == (w, h), "ICO PNG dimensions mismatch")
            depths = {0: (1, 2, 4, 8, 16), 2: (8, 16), 3: (1, 2, 4, 8), 4: (8, 16), 6: (8, 16)}
            check(payload[24] in depths.get(payload[25], ()) and payload[26:28] == b"\0\0" and payload[28] <= 1, "Invalid ICO PNG metadata")
        else:
            check(len(payload) >= 40, "Truncated DIB header")
            header, pw, ph, pp, pb, compression = struct.unpack_from("<IiiHHI", payload)
            check(header in (40, 52, 56, 108, 124) and header <= size and pw == w and ph == h * 2 and pp == planes == 1 and pb == bits and bits != 0 and compression in (0, 3, 6), "Invalid ICO DIB metadata/dimensions")
        check(bits < 8 or colors == 0 or bits == 8, "Invalid ICO color count")
        frames.append((w, payload, data[at:at + 12]))
    return frames


def inspect_pe(data):
    check(len(data) >= 64 and data[:2] == b"MZ", "Invalid PE: missing MZ")
    pe = struct.unpack_from("<I", data, 60)[0]
    check(pe >= 64 and pe + 24 <= len(data) and data[pe:pe + 4] == b"PE\0\0", "Invalid PE signature")
    sections = struct.unpack_from("<H", data, pe + 6)[0]
    optional_size = struct.unpack_from("<H", data, pe + 20)[0]
    check(1 <= sections <= 96 and struct.unpack_from("<H", data, pe + 22)[0] & 2, "Invalid PE executable/sections")
    opt = pe + 24
    check(opt + optional_size + sections * 40 <= len(data) and optional_size >= 2, "Truncated PE optional/section headers")
    magic = struct.unpack_from("<H", data, opt)[0]
    directory = {0x10b: 96, 0x20b: 112}.get(magic)
    check(directory is not None and optional_size >= directory + 40, "Unsupported PE optional header")
    check(struct.unpack_from("<I", data, opt + directory - 4)[0] >= 5, "Missing PE data directories")
    resource_rva, resource_size = struct.unpack_from("<II", data, opt + directory + 16)
    check(resource_rva != 0 and resource_size >= 16, "Missing PE resource directory")
    certificate_offset, certificate_size = struct.unpack_from("<II", data, opt + directory + 32)
    check(certificate_offset == certificate_size == 0, "Refusing nonzero PE certificate table: signing is not supported; no signature was stripped")
    relocation_rva, relocation_size = (struct.unpack_from("<II", data, opt + directory + 40)
        if optional_size >= directory + 48 and struct.unpack_from("<I", data, opt + directory - 4)[0] >= 6 else (0, 0))
    immutable = []
    resource_sections = 0
    for index in range(sections):
        at = opt + optional_size + index * 40
        virtual_size, rva, size, offset = struct.unpack_from("<IIII", data, at + 8)
        check(offset + size <= len(data), "Truncated PE section")
        if rva <= resource_rva < rva + max(virtual_size, size):
            check(resource_rva + resource_size <= rva + size, "Invalid PE resource range")
            resource_sections += 1
        else:
            name = data[at:at + 8]
            flags = struct.unpack_from("<I", data, at + 36)[0]
            # UpdateResource may move a following dedicated base-relocation section
            # when .rsrc grows. Its directory must identify the entire same byte table.
            dedicated_relocations = (name.rstrip(b"\0") == b".reloc" and
                relocation_rva == rva and relocation_size == virtual_size and
                virtual_size > 0 and not flags & 0x20000020)
            coordinate = "base-relocation-directory" if dedicated_relocations else rva
            immutable.append((name, coordinate, virtual_size, size, flags, data[offset:offset + size]))
    check(resource_sections == 1, "Unmapped/ambiguous PE resource directory")
    return immutable


class NativeResources:
    def __init__(self):
        check(os.name == "nt", "Windows native resource API is required")
        self.dll = ctypes.WinDLL("kernel32", use_last_error=True)
        ptr, word, dword, boolean = ctypes.c_void_p, wintypes.WORD, wintypes.DWORD, wintypes.BOOL
        self.type_callback = ctypes.WINFUNCTYPE(boolean, ptr, ptr, ctypes.c_ssize_t)
        self.name_callback = ctypes.WINFUNCTYPE(boolean, ptr, ptr, ptr, ctypes.c_ssize_t)
        self.lang_callback = ctypes.WINFUNCTYPE(boolean, ptr, ptr, ptr, word, ctypes.c_ssize_t)
        declarations = {
            "LoadLibraryExW": ([wintypes.LPCWSTR, ptr, dword], ptr),
            "FreeLibrary": ([ptr], boolean),
            "EnumResourceTypesW": ([ptr, self.type_callback, ctypes.c_ssize_t], boolean),
            "EnumResourceNamesW": ([ptr, ptr, self.name_callback, ctypes.c_ssize_t], boolean),
            "EnumResourceLanguagesW": ([ptr, ptr, ptr, self.lang_callback, ctypes.c_ssize_t], boolean),
            "FindResourceExW": ([ptr, ptr, ptr, word], ptr),
            "SizeofResource": ([ptr, ptr], dword),
            "LoadResource": ([ptr, ptr], ptr),
            "LockResource": ([ptr], ptr),
            "BeginUpdateResourceW": ([wintypes.LPCWSTR, boolean], ptr),
            "UpdateResourceW": ([ptr, ptr, ptr, word, ptr, dword], boolean),
            "EndUpdateResourceW": ([ptr, boolean], boolean),
        }
        for name, (arguments, result) in declarations.items():
            function = getattr(self.dll, name)
            function.argtypes, function.restype = arguments, result

    @staticmethod
    def failure(operation):
        return ValueError(operation + " failed (Windows error %d)" % ctypes.get_last_error())

    @staticmethod
    def name(pointer):
        value = pointer or 0
        return value if value <= 65535 else ctypes.wstring_at(value)

    @staticmethod
    def argument(value):
        return ctypes.c_void_p(value) if isinstance(value, int) else ctypes.cast(ctypes.c_wchar_p(value), ctypes.c_void_p)

    @contextlib.contextmanager
    def mapped(self, path):
        module = self.dll.LoadLibraryExW(str(path), None, 0x22)  # DATAFILE | IMAGE_RESOURCE; never runs code
        if not module:
            raise self.failure("LoadLibraryExW")
        try:
            yield module
        finally:
            if not self.dll.FreeLibrary(module):
                raise self.failure("FreeLibrary")

    def enumerate(self, path):
        result = {}
        with self.mapped(path) as module:
            types = []
            def collect_type(_module, resource_type, _parameter):
                types.append(self.name(resource_type))
                return True
            callback = self.type_callback(collect_type)
            if not self.dll.EnumResourceTypesW(module, callback, 0):
                raise self.failure("EnumResourceTypesW")
            for resource_type in types:
                names = []
                def collect_name(_module, _type, name, _parameter):
                    names.append(self.name(name))
                    return True
                callback = self.name_callback(collect_name)
                if not self.dll.EnumResourceNamesW(module, self.argument(resource_type), callback, 0):
                    raise self.failure("EnumResourceNamesW")
                for name in names:
                    languages = []
                    def collect_lang(_module, _type, _name, lang, _parameter):
                        languages.append(lang)
                        return True
                    callback = self.lang_callback(collect_lang)
                    if not self.dll.EnumResourceLanguagesW(module, self.argument(resource_type), self.argument(name), callback, 0):
                        raise self.failure("EnumResourceLanguagesW")
                    for lang in languages:
                        found = self.dll.FindResourceExW(module, self.argument(resource_type), self.argument(name), lang)
                        if not found:
                            raise self.failure("FindResourceExW")
                        size = self.dll.SizeofResource(module, found)
                        loaded = self.dll.LoadResource(module, found)
                        locked = self.dll.LockResource(loaded) if loaded else None
                        if size and not locked:
                            raise self.failure("LoadResource/LockResource")
                        key = (resource_type, name, lang)
                        check(key not in result, "Duplicate native resource identity")
                        result[key] = ctypes.string_at(locked, size) if size else b""
        return result  # mapping released BEFORE BeginUpdateResourceW

    def replace(self, path, before, frames):
        update = self.dll.BeginUpdateResourceW(str(path), False)
        if not update:
            raise self.failure("BeginUpdateResourceW")
        try:
            for (resource_type, name, lang) in before:
                if resource_type in (3, 14):
                    if not self.dll.UpdateResourceW(update, self.argument(resource_type), self.argument(name), lang, None, 0):
                        raise self.failure("UpdateResourceW(delete)")
            group = struct.pack("<HHH", 0, 1, len(frames))
            for index, (_width, payload, directory) in enumerate(frames, 1):
                buffer = ctypes.create_string_buffer(payload)
                if not self.dll.UpdateResourceW(update, self.argument(3), self.argument(index), 1033, buffer, len(payload)):
                    raise self.failure("UpdateResourceW(icon)")
                group += directory + struct.pack("<H", index)
            buffer = ctypes.create_string_buffer(group)
            if not self.dll.UpdateResourceW(update, self.argument(14), self.argument(1), 1033, buffer, len(group)):
                raise self.failure("UpdateResourceW(group)")
            handle, update = update, None  # End consumes the handle even on failure
            if not self.dll.EndUpdateResourceW(handle, False):
                raise self.failure("EndUpdateResourceW")
            return group
        finally:
            if update:
                self.dll.EndUpdateResourceW(update, True)


def set_windows_icon(exe, icon):
    exe = Path(exe).absolute()
    check(exe.name == "VTuber Core.exe", "Only basename VTuber Core.exe is allowed")
    check(exe.is_file() and not exe.is_symlink() and exe.stat().st_nlink == 1, "Target must be an existing regular, non-linked executable")
    check(not any(part.lower() == "node_modules" for part in exe.parts), "Refusing installed upstream Electron/node_modules executable")
    frames = parse_ico(Path(icon).read_bytes())
    original = exe.read_bytes()
    immutable = inspect_pe(original)
    api = NativeResources()
    old_hash = hashlib.sha256(original).hexdigest()
    temporary = None
    try:
        descriptor, name = tempfile.mkstemp(prefix=".vtuber-icon-", suffix=".exe", dir=exe.parent)
        temporary = Path(name)
        os.close(descriptor)
        shutil.copyfile(exe, temporary)
        check(hashlib.sha256(temporary.read_bytes()).hexdigest() == old_hash, "Target changed during copy")
        before = api.enumerate(temporary)
        group = api.replace(temporary, before, frames)
        after = api.enumerate(temporary)
        expected = {key: value for key, value in before.items() if key[0] not in (3, 14)}
        expected[(14, 1, 1033)] = group
        for index, (_width, payload, _directory) in enumerate(frames, 1):
            expected[(3, index, 1033)] = payload
        check(after == expected, "Native icon readback/non-icon resource preservation failed")
        updated = temporary.read_bytes()
        check(inspect_pe(updated) == immutable, "Non-resource PE section changed")
        check(hashlib.sha256(exe.read_bytes()).hexdigest() == old_hash, "Original target changed before atomic replace")
        with temporary.open("r+b") as output:
            os.fsync(output.fileno())
        os.replace(temporary, exe)
        temporary = None
        return {"matched": True, "groupCount": 1, "frames": len(frames), "frameSizes": [frame[0] for frame in frames], "oldSha256": old_hash, "newSha256": hashlib.sha256(updated).hexdigest(), "unsigned": True}
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--exe", required=True)
    parser.add_argument("--icon", required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(set_windows_icon(args.exe, args.icon), separators=(",", ":")))
    except (OSError, ValueError, struct.error) as error:
        # Do not echo caller paths or native command arguments.
        message = str(error) if isinstance(error, (ValueError, struct.error)) else "Windows resource/file operation failed"
        print(json.dumps({"matched": False, "error": message}), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
