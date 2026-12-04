# Distribution and data

The source archive contains the files listed in `release-manifest.json`, including code, documentation, an empty configuration example, and synthetic tests. Each installation creates its own runtime data.

Keep VS Code storage, profiles, credentials, tokens, databases, attachments, identity records, logs, screenshots, caches, and backups out of releases. Ignore rules help prevent accidental inclusion. Once a file is committed, review the Git history before making a repository public.

## Release checks

`tools/release_audit.py` checks the manifest, symbolic links, common signs of private data, and tracked files outside the manifest. Review the archive contents and reachable Git history separately.

`tools/package.py` builds from a clean copy, installs dependencies from the lockfile, runs tests, and checks the VSIX contents. The VSIX includes the runtime code, interface, documentation, icon, and production dependencies with their licenses. Development dependencies and the Codex and Cloudflare binaries are installed separately.

## Dependencies and license

`ws` 8.23.1 and `qrcode` 1.5.4 are pinned in the lockfile. Playwright is a development dependency.

Setup can download Cloudflared 2026.11.2 from the official release assets. It checks SHA-256 separately for Intel and Apple Silicon before installation. You can also choose an existing local copy. [Cloudflare release assets](https://github.com/cloudflare/cloudflared/releases/tag/2026.11.2)

The project is licensed under GPL-3.0-only. The source archive and VSIX include the full license. The publisher identifier in the manifest is used for manual VSIX installation.
