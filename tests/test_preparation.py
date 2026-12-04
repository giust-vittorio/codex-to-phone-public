import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import configure
import release_audit


class PreparationTests(unittest.TestCase):
    def setUp(self):
        (ROOT / 'runtime').mkdir(exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir=ROOT / 'runtime')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.workspace = self.root / 'workspace'
        self.workspace.mkdir()
        self.data = {'schema_version': 1, 'display_name': 'Test bridge',
                     'public_url': 'https://bridge.example.invalid', 'workspace': str(self.workspace)}

    def test_empty_template_requires_users_settings(self):
        data = json.loads((ROOT / 'config/config.example.json').read_text())
        self.assertEqual(len(configure.validate(data)), 3)
        self.assertNotIn('access_key', data)

    def test_each_installation_gets_independent_private_key(self):
        a = self.root / 'a/config.json'
        b = self.root / 'b/config.json'
        first = configure.save(self.data, a)
        second = configure.save(self.data, b)
        self.assertNotEqual(first['access_key'], second['access_key'])
        self.assertEqual(configure.validate(first, require_key=True), [])
        self.assertEqual(a.stat().st_mode & 0o777, 0o600)
        self.assertEqual(a.parent.stat().st_mode & 0o777, 0o700)

    def test_second_run_preserves_existing_configuration(self):
        target = self.root / 'runtime/config.json'
        configure.save(self.data, target)
        before = target.read_bytes()
        with self.assertRaises(FileExistsError):
            configure.save(self.data, target)
        self.assertEqual(target.read_bytes(), before)

    def test_url_cannot_embed_credentials_or_access_key(self):
        for url in ['http://bridge.example.invalid', 'https://' + 'user:pass' + '@' + 'bridge.example.invalid',
                    'https://bridge.example.invalid/' + '#key=fixture', 'https://bridge.example.invalid/path',
                    'https://bridge.example.invalid:bad', 'https://bridge.example.invalid/?secret=fixture']:
            self.assertTrue(configure.validate(dict(self.data, public_url=url)))

    def test_config_destination_symlink_is_never_followed(self):
        outside = self.root / 'original.json'
        outside.write_text('preserve')
        target = self.root / 'linked.json'
        target.symlink_to(outside)
        with self.assertRaises(FileExistsError):
            configure.save(self.data, target)
        self.assertEqual(outside.read_text(), 'preserve')

    def test_preparation_manifest_is_clean(self):
        self.assertEqual(release_audit.audit(), [])

    def test_release_audit_catches_private_link_without_echoing_value(self):
        (self.root / 'release-manifest.json').write_text(json.dumps({'files': ['candidate.txt']}))
        candidate = self.root / 'candidate.txt'
        private = 'https://bridge.example.invalid/' + '#key=' + 'fixture-secret'
        candidate.write_text(private)
        errors = release_audit.audit(self.root)
        self.assertTrue(errors)
        self.assertNotIn(private, str(errors))

    def test_private_runtime_is_refused_even_if_added_to_manifest(self):
        (self.root / 'release-manifest.json').write_text(json.dumps({'files': ['runtime/config.json']}))
        (self.root / 'runtime').mkdir()
        (self.root / 'runtime/config.json').write_text('{}')
        self.assertTrue(release_audit.audit(self.root))

    def test_release_audit_refuses_symlinks(self):
        (self.root / 'release-manifest.json').write_text(json.dumps({'files': ['candidate.txt']}))
        (self.root / 'candidate.txt').symlink_to(ROOT / 'README.md')
        self.assertTrue(release_audit.audit(self.root))


if __name__ == '__main__':
    unittest.main()
