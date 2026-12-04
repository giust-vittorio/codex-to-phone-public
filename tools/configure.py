#!/usr/bin/env python3
"""Prepare local settings only: no networking, login or application changes."""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import sys
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'runtime' / 'config.json'


def valid_hostname(hostname):
    try:
        ipaddress.ip_address(hostname)
        return True
    except ValueError:
        pass
    try:
        ascii_host = hostname.encode('idna').decode('ascii').rstrip('.')
    except UnicodeError:
        return False
    return (0 < len(ascii_host) <= 253
            and all(re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?', label)
                    for label in ascii_host.split('.')))


def validate(data, require_key=False):
    if not isinstance(data, dict):
        return ['Configurazione non valida.']
    errors = []
    if type(data.get('schema_version')) is not int or data['schema_version'] != 1:
        errors.append('Versione della configurazione non supportata.')
    name = data.get('display_name')
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 60 or not name.isprintable():
        errors.append('Nome richiesto: da 1 a 60 caratteri senza caratteri di controllo.')
    try:
        raw = data.get('public_url')
        if not isinstance(raw, str) or any(c.isspace() for c in raw):
            raise ValueError()
        url = urlsplit(raw)
        if (url.scheme != 'https' or not url.hostname or not valid_hostname(url.hostname)
                or url.username is not None
                or url.password is not None or url.query or url.fragment
                or url.path not in ('', '/') or url.port == 0):
            raise ValueError()
    except (TypeError, ValueError):
        errors.append('Inserisci un indirizzo HTTPS di base, senza credenziali, chiavi o percorsi.')
    workspace = data.get('workspace')
    try:
        if not isinstance(workspace, str) or not workspace or not Path(workspace).expanduser().is_dir():
            raise ValueError()
    except (OSError, ValueError):
        errors.append('Scegli una cartella workspace esistente sul tuo computer.')
    if require_key and not re.fullmatch(r'[A-Za-z0-9_-]{40,}', str(data.get('access_key', ''))):
        errors.append('Chiave locale mancante o non valida.')
    if set(data) - {'schema_version', 'display_name', 'public_url', 'workspace', 'access_key'}:
        errors.append('Sono presenti campi di configurazione sconosciuti.')
    return errors


def save(data, destination=CONFIG):
    errors = validate(data)
    if errors:
        raise ValueError('\n'.join(errors))
    destination = Path(destination)
    if destination.parent.is_symlink():
        raise ValueError('La cartella dei dati locali non può essere un collegamento simbolico.')
    destination.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    os.chmod(destination.parent, 0o700)
    prepared = dict(data, display_name=data['display_name'].strip(),
                    workspace=str(Path(data['workspace']).expanduser().resolve()),
                    public_url=data['public_url'].rstrip('/'),
                    access_key=secrets.token_urlsafe(32))
    # Exclusive creation prevents replacing an existing key or following a symlink.
    descriptor = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'w') as output:
        json.dump(prepared, output, ensure_ascii=False, indent=2)
        output.write('\n')
    return prepared


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Validate existing local settings without connecting.')
    args = parser.parse_args()
    try:
        if args.check:
            if CONFIG.is_symlink() or CONFIG.parent.is_symlink():
                raise ValueError('Collegamento simbolico non consentito per la configurazione locale.')
            errors = validate(json.loads(CONFIG.read_text()), require_key=True)
            if CONFIG.stat().st_mode & 0o077:
                errors.append('Il file di configurazione deve essere privato (permessi 600).')
            if errors:
                raise ValueError('\n'.join(errors))
            print('Configurazione locale valida. Collegamento e Codex non ancora verificati.')
        else:
            if CONFIG.exists() or CONFIG.is_symlink():
                raise FileExistsError()
            print('Preparazione locale: nessun tunnel, login o servizio verrà avviato.')
            save({'schema_version': 1, 'display_name': input('Nome del collegamento: ').strip(),
                  'workspace': input('Cartella workspace: ').strip(),
                  'public_url': input('Il tuo indirizzo HTTPS: ').strip()})
            print('Configurazione privata salvata in runtime/config.json. Chiave generata localmente e non mostrata.')
            print('Questa base preparatoria non avvia ancora il ponte.')
        return 0
    except FileExistsError:
        print('Configurazione già presente: conservata. Usa --check per verificarla.', file=sys.stderr)
    except FileNotFoundError:
        print('Configurazione locale assente. Avvia prima il configuratore.', file=sys.stderr)
    except (ValueError, EOFError) as error:
        print(str(error) if isinstance(error, ValueError) else 'Configurazione annullata.', file=sys.stderr)
    except OSError:
        print('Configurazione locale non accessibile; nessun servizio avviato.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
