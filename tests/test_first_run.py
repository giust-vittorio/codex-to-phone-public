"""Run the real configurator in independent clean copies, using synthetic inputs."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class FirstRunTests(unittest.TestCase):
    def setUp(self):
        (ROOT / 'runtime').mkdir(exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(prefix='first-run-', dir=ROOT / 'runtime')
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.copies = []
        for label in ('A', 'B'):
            root = self.base / ('Installation ' + label)
            (root / 'tools').mkdir(parents=True)
            (root / 'workspace').mkdir()
            shutil.copyfile(ROOT / 'tools/configure.py', root / 'tools/configure.py')
            self.copies.append(root)

    def run_cli(self, root, args=(), fields=None):
        return subprocess.run([sys.executable, str(root / 'tools/configure.py'), *args],
                              input='' if fields is None else '\n'.join(fields) + '\n',
                              text=True, capture_output=True, cwd=self.base, timeout=10,
                              env=dict(os.environ, PYTHONDONTWRITEBYTECODE='1'))

    def configure(self, root, name='Synthetic bridge'):
        result = self.run_cli(root, fields=[name, str(root / 'workspace'), 'https://bridge.example.invalid'])
        self.assertEqual(result.returncode, 0)
        config = json.loads((root / 'runtime/config.json').read_text())
        self.assertNotIn(config['access_key'], result.stdout + result.stderr)
        return config

    def test_two_first_runs_are_independent_and_pass_check(self):
        configs = [self.configure(root, 'Bridge ' + str(index)) for index, root in enumerate(self.copies)]
        self.assertNotEqual(configs[0]['access_key'], configs[1]['access_key'])
        self.assertNotEqual(configs[0]['workspace'], configs[1]['workspace'])
        for root, data in zip(self.copies, configs):
            self.assertEqual(data['workspace'], str(root / 'workspace'))
            self.assertEqual(self.run_cli(root, ['--check']).returncode, 0)
            self.assertEqual((root / 'runtime/config.json').stat().st_mode & 0o777, 0o600)

    def test_second_run_cannot_replace_an_existing_key(self):
        root = self.copies[0]
        config = self.configure(root)
        original = (root / 'runtime/config.json').read_bytes()
        result = self.run_cli(root, fields=['Replacement', str(root / 'workspace'), 'https://new.example.invalid'])
        self.assertEqual(result.returncode, 1)
        self.assertEqual((root / 'runtime/config.json').read_bytes(), original)
        self.assertNotIn(config['access_key'], result.stdout + result.stderr)

    def test_invalid_setup_creates_no_configuration(self):
        root = self.copies[0]
        for url in ('http://bridge.example.invalid', 'https://.', 'https://<invalid>',
                    'https://bridge.example.invalid/?credential=fixture'):
            result = self.run_cli(root, fields=['Synthetic bridge', str(root / 'workspace'), url])
            self.assertEqual(result.returncode, 1, 'An invalid address was accepted.')
            self.assertFalse((root / 'runtime/config.json').exists())
        result = self.run_cli(root, fields=['Synthetic bridge', str(root / 'missing'), 'https://bridge.example.invalid'])
        self.assertEqual(result.returncode, 1)
        self.assertFalse((root / 'runtime/config.json').exists())

    def test_check_rejects_exposed_file_and_symlink(self):
        root = self.copies[0]
        self.configure(root)
        path = root / 'runtime/config.json'
        path.chmod(0o644)
        self.assertEqual(self.run_cli(root, ['--check']).returncode, 1)
        path.chmod(0o600)
        second = self.copies[1]
        self.configure(second)
        before = (second / 'runtime/config.json').read_bytes()
        path.unlink()
        path.symlink_to(second / 'runtime/config.json')
        self.assertEqual(self.run_cli(root, ['--check']).returncode, 1)
        self.assertEqual((second / 'runtime/config.json').read_bytes(), before)


if __name__ == '__main__':
    unittest.main()
