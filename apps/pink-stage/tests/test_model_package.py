"""Offline model-package regression tests; fixtures never touch original models."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
import zipfile

HELPER = Path(__file__).resolve().parents[1] / 'model-package.py'
spec = importlib.util.spec_from_file_location('model_package', HELPER)
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


def png(width=16, height=16):
    return b'\x89PNG\r\n\x1a\n' + struct.pack('>I', 13) + b'IHDR' + struct.pack('>II', width, height) + b'\x08\x06\x00\x00\x00' + b'fake-crc'


def fixture():
    model = {'Version': 3, 'FileReferences': {'Moc': 'Demo.moc3', 'Textures': ['textures/atlas.png'], 'Expressions': [{'Name': 'Smile', 'File': 'Smile.exp3.json'}], 'Motions': {'Idle': [{'File': 'idle.motion3.json', 'Sound': 'voice.wav'}]}}}
    return {'Demo.model3.json': json.dumps(model).encode(), 'Demo.moc3': b'MOC3\x05' + bytes(64), 'textures/atlas.png': png(), 'Smile.exp3.json': b'{"Type":"Live2D Expression","Parameters":[]}', 'idle.motion3.json': b'{"Version":3,"Curves":[]}', 'voice.wav': b'RIFFfake', 'LICENSE': b'Example fixture licence\n', 'ATTRIBUTION.md': b'Fixture author\n'}


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='model-package-', dir=Path(__file__).parent)
        self.root = Path(self.temp.name)
        self.addCleanup(self.temp.cleanup)

    def local(self, files=None):
        root = self.root / 'local'
        root.mkdir()
        for name, data in (files or fixture()).items():
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        return root

    def archive(self, files=None, compression=zipfile.ZIP_STORED):
        path = self.root / 'input.zip'
        with zipfile.ZipFile(path, 'w', compression=compression) as archive:
            items = (files or fixture()).items() if isinstance(files or fixture(), dict) else files
            for name, data in items:
                info = zipfile.ZipInfo('placeholder')
                info.filename = name
                info.orig_filename = name
                info.compress_type = compression
                archive.writestr(info, data)
        return path

    def reject_archive(self, files, code=None, compression=zipfile.ZIP_STORED):
        path = self.archive(files, compression)
        out = self.root / 'unpacked'
        with self.assertRaises(package.PackageError) as error:
            package.unpack(path, out)
        if code:
            self.assertEqual(error.exception.code, code)
        self.assertFalse(out.exists())

    def test_inspect_pack_unpack_export_exact_roundtrip(self):
        files = fixture()
        root = self.local(files)
        before = {n: hashlib.sha256(d).hexdigest() for n, d in files.items()}
        manifest = package.inspect(root / 'Demo.model3.json')
        self.assertEqual(manifest['entry'], 'Demo.model3.json')
        self.assertEqual(manifest['mocVersion'], 5)
        self.assertEqual(manifest['expressions'], ['Smile'])
        self.assertEqual(manifest['motions'], [{'group': 'Idle', 'count': 1}])
        self.assertFalse(manifest['handGestures'])
        self.assertEqual(manifest['bytes'], sum(len(d) for d in files.values()))
        self.assertEqual({f['path']: f['sha256'] for f in manifest['files']}, before)
        packed = package.pack_local(root / 'Demo.model3.json', self.root / 'packed.zip')
        managed = self.root / 'managed'
        unpacked = package.unpack(packed['zip'], managed)
        self.assertFalse((managed / 'manifest.json').exists())
        (managed / 'meta.json').write_text('{"accessKey":"secret"}')
        (managed / 'config.json').write_text('{"token":"secret"}')
        (managed / 'access-key.txt').write_text('secret')
        exported = package.export(managed, unpacked['entry'], self.root / 'export.zip')
        self.assertEqual(exported['files'], manifest['files'])
        second = self.root / 'second'
        package.unpack(exported['zip'], second)
        self.assertEqual({p.relative_to(second).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in second.rglob('*') if p.is_file()}, before)
        self.assertEqual({n: hashlib.sha256((root / n).read_bytes()).hexdigest() for n in files}, before)

    def test_prefix_preserved_and_multiple_entries_require_selection(self):
        files = {'package/' + n: d for n, d in fixture().items()}
        files['package/Other.model3.json'] = files['package/Demo.model3.json']
        source = self.archive(files)
        with self.assertRaisesRegex(package.PackageError, '--entry'):
            package.unpack(source, self.root / 'auto')
        manifest = package.unpack(source, self.root / 'selected', 'package/Demo.model3.json')
        self.assertEqual(manifest['entry'], 'package/Demo.model3.json')
        self.assertTrue((self.root / 'selected/package/LICENSE').is_file())

    def test_path_traversal_platform_and_url_paths_rejected(self):
        for path in ('../evil.json', '/absolute.json', 'C:/evil.json', 'a\\evil.json', 'a/../evil.json', 'a//b.json', 'a/%2e.json', 'a?b.json', 'a#b.json', 'a:b.json', 'NUL.json', 'COM1.txt', 'a./b.json', 'a/evil\x00.json'):
            with self.subTest(path=repr(path)):
                files = fixture()
                files[path] = b'{}'
                self.reject_archive(files, 'invalid_path')

    def test_reserved_names_do_not_overmatch(self):
        for name in ('CONfile.txt', 'AUXiliary.json', 'NULlabel.md', 'COM10.txt', 'LPT10.txt', 'access-key.txt'):
            self.assertEqual(package.safe_path(name), name)
        for name in ('CON.txt', 'NUL', 'AUX.json', 'COM1.txt', 'LPT9'):
            with self.assertRaises(package.PackageError):
                package.safe_path(name)

    def test_casefold_and_file_directory_duplicates(self):
        for extra in ({'demo.MODEL3.json': b'{}'}, {'Textures/other.png': png()}, {'textures': b'data'}):
            with self.subTest(extra=tuple(extra)):
                files = fixture()
                files.update(extra)
                if 'textures' in extra:
                    files['textures'] = b'data'
                    with self.assertRaises(package.PackageError):
                        package.check_names(list(files))
                else:
                    self.reject_archive(files, 'path_collision')
        with contextlib.redirect_stderr(io.StringIO()):
            files = list(fixture().items()) + [('Demo.model3.json', b'{}')]
            self.reject_archive(files, 'path_collision')

    def test_missing_remote_parent_and_wrong_case_references(self):
        for value in ('missing.moc3', 'demo.moc3', 'https://example.test/a.moc3', '../Demo.moc3', 'Demo.moc3?x=1', 'Demo%2emoc3'):
            files = fixture()
            model = json.loads(files['Demo.model3.json'])
            model['FileReferences']['Moc'] = value
            files['Demo.model3.json'] = json.dumps(model).encode()
            self.reject_archive(files)

    def test_code_and_executable_files_rejected(self):
        for name in ('runtime.js', 'install.py', 'payload.exe', 'preview.html', 'core.dll', 'art.psd'):
            files = fixture()
            files[name] = b'not a model resource'
            self.reject_archive(files, 'forbidden_file')

    def test_symlink_zip_rejected(self):
        source = self.archive()
        with zipfile.ZipFile(source, 'a') as archive:
            link = zipfile.ZipInfo('link.json')
            link.create_system = 3
            link.external_attr = (stat.S_IFLNK | 0o777) << 16
            archive.writestr(link, '../outside')
        with self.assertRaisesRegex(package.PackageError, 'Symlink'):
            package.unpack(source, self.root / 'out')

    def test_bomb_json_count_size_and_ratio_caps(self):
        files = fixture()
        files['zeros.moc3'] = bytes(400000)
        self.reject_archive(files, 'compression_ratio', zipfile.ZIP_DEFLATED)
        for limit, value in [('MAX_FILES', 2), ('MAX_TOTAL_BYTES', 10), ('MAX_FILE_BYTES', 8), ('MAX_JSON_BYTES', 16), ('MAX_ZIP_BYTES', 8)]:
            with self.subTest(limit=limit), mock.patch.object(package, limit, value):
                self.reject_archive(fixture())

    def test_moc_texture_schema_and_motion_caps(self):
        for data in (b'bad', b'MOC3\x00', b'MOC3\x06'):
            files = fixture()
            files['Demo.moc3'] = data
            self.reject_archive(files, 'unsupported_moc')
        files = fixture()
        files['textures/atlas.png'] = png(8193, 1)
        self.reject_archive(files, 'texture_limit')
        files = fixture()
        model = json.loads(files['Demo.model3.json'])
        model['FileReferences']['Motions']['Idle'] *= 257
        files['Demo.model3.json'] = json.dumps(model).encode()
        self.reject_archive(files, 'motion_limit')
        files = fixture()
        files['Demo.model3.json'] = b'{"Version":3,"Version":3}'
        self.reject_archive(files, 'invalid_json')

    def test_existing_outputs_untouched_and_new_output_cleanup(self):
        root = self.local()
        out = self.root / 'already'
        out.mkdir()
        keep = out / 'keep.txt'
        keep.write_bytes(b'unchanged')
        source = self.archive()
        with self.assertRaises(package.PackageError):
            package.unpack(source, out)
        self.assertEqual(keep.read_bytes(), b'unchanged')
        target = self.root / 'keep.zip'
        target.write_bytes(b'original')
        with self.assertRaises(package.PackageError):
            package.pack_local(root / 'Demo.model3.json', target)
        self.assertEqual(target.read_bytes(), b'original')
        with mock.patch.object(package, 'MAX_ZIP_BYTES', 8):
            with self.assertRaises(package.PackageError):
                package.pack_local(root / 'Demo.model3.json', self.root / 'removed.zip')
        self.assertFalse((self.root / 'removed.zip').exists())

    def test_cli_stdout_json_and_stable_stderr_errors(self):
        root = self.local()
        result = subprocess.run([sys.executable, '-B', str(HELPER), 'inspect', '--source', str(root / 'Demo.model3.json')], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)['name'], 'Demo')
        self.assertEqual(result.stderr, '')
        result = subprocess.run([sys.executable, '-B', str(HELPER), 'unpack', '--source', str(self.root / 'missing.zip'), '--output', str(self.root / 'out')], capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, '')
        self.assertIn('code', json.loads(result.stderr)['error'])
        self.assertNotIn(str(self.root), result.stderr)



    def test_referenced_plain_config_cannot_be_packaged_as_runtime_json(self):
        for role, name in [('Physics', 'config.json'), ('Physics', 'secrets.physics3.json'), ('Pose', 'secrets.pose3.json'), ('DisplayInfo', 'secrets.cdi3.json'), ('UserData', 'secrets.userdata3.json')]:
            with self.subTest(role=role, name=name):
                files = fixture()
                model = json.loads(files['Demo.model3.json'])
                model['FileReferences'][role] = name
                files['Demo.model3.json'] = json.dumps(model).encode()
                files[name] = b'{"apiKey":"not-a-model-resource"}'
                self.reject_archive(files, 'invalid_resource')
        for role, name in [('Expressions', 'secrets.exp3.json'), ('Motions', 'secrets.motion3.json')]:
            files = fixture()
            model = json.loads(files['Demo.model3.json'])
            if role == 'Expressions':
                model['FileReferences'][role] = [{'Name': 'Bad', 'File': name}]
            else:
                model['FileReferences'][role] = {'Bad': [{'File': name}]}
            files['Demo.model3.json'] = json.dumps(model).encode()
            files[name] = b'{"accessToken":"not-a-model-resource"}'
            self.reject_archive(files, 'invalid_resource')

if __name__ == '__main__':
    unittest.main()
