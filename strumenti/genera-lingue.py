#!/usr/bin/env python3
"""Build the local, complete translation catalog; no network service required."""
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANGUAGES = ('it', 'en', 'es', 'fr', 'de', 'pt', 'ru', 'zh-CN', 'ja', 'ko')


def build():
    catalog = {language: {} for language in LANGUAGES}
    with (ROOT / 'strumenti/traduzioni-interfaccia.tsv').open(newline='') as source:
        reader = csv.DictReader(source, delimiter='\t')
        if tuple(reader.fieldnames or ()) != LANGUAGES:
            raise ValueError('Translation columns do not match supported languages')
        for row in reader:
            key = row['it']
            if not key or key in catalog['it'] or any(not row.get(code) for code in LANGUAGES) or None in row:
                raise ValueError('Duplicate or incomplete translation: ' + str(key))
            for code in LANGUAGES:
                if set(re.findall(r'\{\w+\}', row[code])) != set(re.findall(r'\{\w+\}', key)):
                    raise ValueError('Translation placeholders do not match: ' + code + ' / ' + key)
                catalog[code][key] = row[code]
    output = '// Generated from strumenti/traduzioni-interfaccia.tsv.\n'
    output += 'window.CHAT_TRANSLATIONS=' + json.dumps(catalog, ensure_ascii=False, separators=(',', ':')) + ';\n'
    (ROOT / 'web/static/locales.js').write_text(output)
    print(f'{len(catalog["en"])} interface strings, {len(catalog)} complete catalogs')


if __name__ == '__main__':
    build()
