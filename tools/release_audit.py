#!/usr/bin/env python3
"""Audit the explicit preparation manifest; not a full security certification."""
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
PATTERNS = [
    re.compile(r'/(?:Users|home)/[A-Za-z0-9._-]+/'),
    re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----'),
    re.compile(r'https?://[^\s"<>]*[?#&]key=[^\s"<>]+', re.I),
    re.compile(r'Bearer\s+[A-Za-z0-9_-]{20,}'),
    re.compile(r'\bsk-[A-Za-z0-9_-]{20,}'),
    re.compile(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b'),
]


def audit(root=ROOT):
    root = Path(root)
    manifest_path = root / 'release-manifest.json'
    if manifest_path.is_symlink():
        return ['Manifest collegato simbolicamente: controllo interrotto.']
    manifest = json.loads(manifest_path.read_text())
    allowed = manifest['files']
    errors = []
    if not isinstance(allowed, list) or len(allowed) != len(set(allowed)):
        return ['Elenco dei file distribuibili non valido.']
    for relative in allowed:
        path = root / relative
        if not isinstance(relative, str) or Path(relative).is_absolute() or '..' in Path(relative).parts:
            errors.append('Percorso non consentito nel manifest.')
            continue
        parts = Path(relative).parts
        if (set(parts) & {'runtime', '.git', '.codex', 'node_modules', '.venv', 'dist', 'build'}
                or path.name.startswith('.env')
                or path.suffix in {'.db', '.log', '.pem', '.key', '.vsix', '.zip', '.png', '.jpeg'}
                or '.sqlite' in path.name):
            errors.append('Materiale locale o artefatto non ammesso nel manifest.')
            continue
        if any(root.joinpath(*parts[:i]).is_symlink() for i in range(1, len(parts) + 1)):
            errors.append('Collegamento simbolico nei file previsti.')
            continue
        if not path.is_file():
            errors.append('File previsto assente: ' + relative)
            continue
        text = path.read_text()
        runtime_id = re.search(r'\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b', text, re.I)
        if relative.startswith('web/static/') and runtime_id:
            errors.append('Identificativo da verificare nel frontend: ' + relative + ' (valore omesso)')
        if any(pattern.search(text) for pattern in PATTERNS):
            errors.append('Possibile dato privato nel file: ' + relative + ' (valore omesso)')
    if (root / '.git').is_symlink():
        errors.append('Metadati Git collegati simbolicamente: controllo interrotto.')
        return errors
    if (root / '.git').exists():
        result = subprocess.run(['git', '-C', str(root), 'ls-files', '-z'], capture_output=True, check=True)
        tracked = set(result.stdout.decode().split('\0')) - {''}
        if tracked - set(allowed):
            errors.append('Git contiene file tracciati fuori dal manifest; revisione necessaria.')
    return errors


def main():
    try:
        errors = audit()
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError):
        errors = ['Controllo non completato; revisionare manifest e file senza pubblicare.']
    for error in errors:
        print(error)
    if not errors:
        print('Manifest preparatorio verificato. Nessuna pubblicazione eseguita; audit completo della release ancora necessario.')
    return bool(errors)


if __name__ == '__main__':
    raise SystemExit(main())
