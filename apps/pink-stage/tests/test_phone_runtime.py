"""Fake ADB replies only: no camera, device, Pillow or GUI required."""
import importlib.util
from pathlib import Path
import subprocess
import sys
import unittest
from unittest import mock

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP))
import phone_runtime as phone


class PhoneRuntimeTests(unittest.TestCase):
    def reply(self, output):
        def run(command, **kwargs):
            self.assertEqual(command, ['fake-adb', 'devices'])
            self.assertTrue(kwargs['check'])
            return subprocess.CompletedProcess(command, 0, stdout=output, stderr='')
        return run

    def test_unique_authorized_device(self):
        output = 'List of devices attached\nblocked unauthorized\nready-device device\noffline-device offline\n'
        self.assertEqual(phone.select_serial('fake-adb', run=self.reply(output)), 'ready-device')

    def test_multiple_devices_require_explicit_serial(self):
        output = 'List of devices attached\nphone-a device\nphone-b device\n'
        with self.assertRaisesRegex(RuntimeError, 'Multiple.*PINK_STAGE_PHONE_SERIAL'):
            phone.select_serial('fake-adb', run=self.reply(output))
        self.assertEqual(phone.select_serial('fake-adb', 'phone-b', run=self.reply(output)), 'phone-b')

    def test_offline_and_unauthorized_devices_fail(self):
        output = 'List of devices attached\nblocked unauthorized\n'
        with self.assertRaisesRegex(RuntimeError, 'No authorized'):
            phone.select_serial('fake-adb', run=self.reply(output))
        with self.assertRaisesRegex(RuntimeError, 'offline or unauthorized'):
            phone.select_serial('fake-adb', 'absent-device', run=self.reply(output))

    def test_defaults_and_no_recording_command(self):
        with mock.patch.object(phone.shutil, 'which', side_effect=lambda name: str(APP / name)):
            config = phone.phone_config({})
        self.assertEqual(config['title'], 'Phone Rear Camera - VTuber Core')
        self.assertEqual(config['serial'], '')
        command = phone.preview_command(config, 'selected-device')
        self.assertIn('--no-audio', command)
        self.assertIn('--camera-id=0', command)
        self.assertFalse(any(arg.startswith('--record') for arg in command))

    def test_capture_import_never_initializes_windows(self):
        spec = importlib.util.spec_from_file_location('phone_capture_test', APP / 'phone-window-frames.py')
        module = importlib.util.module_from_spec(spec)
        with mock.patch.object(phone.subprocess, 'Popen', side_effect=AssertionError('Unexpected process')):
            spec.loader.exec_module(module)
        self.assertIsNone(module.user)
        self.assertEqual(module.TITLE, phone.DEFAULT_TITLE)


if __name__ == '__main__':
    unittest.main()
