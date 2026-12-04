#!/usr/bin/env python3
"""Build a development VSIX from a clean manifest copy; never publish or install it."""
import argparse
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile
from release_audit import audit

ROOT = Path(__file__).resolve().parents[1]


def run(command, root, env):
    print('Verifica: ' + Path(command[0]).name + ' ' + command[1], flush=True)
    result = subprocess.run(command, cwd=root, env=env, capture_output=True, text=True, timeout=180)
    if result.returncode:
        print(re.sub(r'[A-Za-z0-9_-]{40,}', '[omesso]', (result.stdout + result.stderr)[-3500:]), file=sys.stderr)
        raise RuntimeError('Controllo o costruzione falliti; nessun pacchetto approvato. I dettagli grezzi non vengono stampati.')


def inspect(archive):
    lock=json.loads((ROOT / 'package-lock.json').read_text())
    dependencies={key for key,value in lock['packages'].items() if key.startswith('node_modules/') and not value.get('dev')}
    with zipfile.ZipFile(archive) as package:
        names = package.namelist()
        for name in names:
            if name.endswith('/'):
                continue
            if Path(name).is_absolute() or '..' in Path(name).parts:
                raise ValueError('Percorso non ammesso nel pacchetto.')
            if name in ('[Content_Types].xml', 'extension.vsixmanifest'):
                continue
            allowed = (name in ('extension/package.json', 'extension/README.md', 'extension/readme.md', 'extension/LICENSE.txt') or
                       any(name.startswith(prefix) for prefix in ('extension/bridge/', 'extension/extension/', 'extension/docs/', 'extension/web/', 'extension/assets/')))
            if not allowed and any(name.startswith('extension/'+dependency+'/') for dependency in dependencies):allowed=True
            if not allowed:
                raise ValueError('File fuori elenco nel pacchetto.')
            if set(Path(name).parts) & {'runtime', '.git', 'tests', '__pycache__'}:
                raise ValueError('Dati locali nel pacchetto.')
        required = {'extension/LICENSE.txt', 'extension/package.json', 'extension/extension/extension.cjs',
                    'extension/bridge/connection.cjs', 'extension/node_modules/ws/index.js',
                    'extension/node_modules/ws/LICENSE','extension/node_modules/qrcode/package.json','extension/web/server.cjs','extension/web/static/index.html','extension/assets/link.svg'}
        if not required.issubset(names):
            raise ValueError('Componente o licenza della dipendenza mancante.')
        return len(names)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--vsce', default=shutil.which('vsce'), help='Path to the free vsce packaging tool.')
    args = parser.parse_args()
    try:
        if not args.vsce or not shutil.which('npm') or not shutil.which('node'):
            raise ValueError('Richiesti Node.js, npm e vsce. Specifica --vsce se necessario.')
        if audit(ROOT):
            raise ValueError('Revisiona i file sorgenti prima di creare il pacchetto.')
        runtime = ROOT / 'runtime'
        if runtime.is_symlink():
            raise ValueError('Directory temporanea non valida.')
        runtime.mkdir(exist_ok=True, mode=0o700)
        destination = ROOT / 'dist'
        if destination.is_symlink():
            raise ValueError('Directory di destinazione non valida.')
        destination.mkdir(exist_ok=True)
        env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1')
        env.pop('NODE_PATH', None)
        with tempfile.TemporaryDirectory(prefix='b-', dir=runtime) as temporary:
            stage = Path(temporary).resolve()
            for relative in json.loads((ROOT / 'release-manifest.json').read_text())['files']:
                target = stage / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / relative, target)
            run(['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], stage, env)
            run(['node', '--test', *[str(file.relative_to(stage)) for file in sorted((stage / 'tests').glob('*.test.cjs'))]], stage, env)
            run([sys.executable, '-m', 'unittest', 'discover', '-s', 'tests'], stage, env)
            version = json.loads((stage / 'package.json').read_text())['version']
            artifact = stage / 'preview.vsix'
            run([str(Path(args.vsce).absolute()), 'package', '--allow-missing-repository',
                 '--no-rewrite-relative-links', '--out', str(artifact)], stage, env)
            count = inspect(artifact)
            output = destination / ('codex-to-phone-' + version + '-dev.vsix')
            shutil.copyfile(artifact, output)
        print('VSIX di sviluppo creato e controllato: ' + output.name)
        print('Test Python e Node superati. Elementi pacchetto: ' + str(count) + '. Nessuna installazione o pubblicazione eseguita.')
        return 0
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired) as error:
        print('Creazione VSIX non completata (' + type(error).__name__ + '); controllare prerequisiti e contenuti prima di distribuire.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
