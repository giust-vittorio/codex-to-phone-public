# Codex to Phone

A VS Code extension that lets you continue working with the Codex session on your Mac from your phone's browser. This is an independent project and is not affiliated with OpenAI.

**Preview v0.0.9.** The setup wizard was tested in a clean VS Code profile on macOS. The extension is distributed as a VSIX through GitHub Releases.

## Getting started

1. Download the [VSIX from GitHub Releases](https://github.com/giust-vittorio/codex-to-phone-public/releases/tag/v0.0.9) and install it using **Extensions: Install from VSIX**. You need macOS, VS Code desktop, and the official Codex extension with an existing ChatGPT session.
2. Open **Codex to Phone → Telefono** in the sidebar and select **Configura collegamento** (Set up connection).
3. Choose a name and workspace. Enter your HTTPS address if you have one, or leave it blank for a temporary tunnel.
4. Select **Usa Codex di questo computer → Collega Codex aperto su questo Mac** (Use Codex on this computer → Connect to running Codex). Setup looks for the local service automatically. Choose which local chats to share, or start with new chats only. If setup cannot find an available shared service, it offers to prepare one using the existing Codex session.
5. Choose a verified download of `cloudflared`, an existing installation of that program, or your own HTTPS tunnel with a fixed local port.
6. If setup finds a running service, you can continue in the same VS Code window. If you choose to prepare a new shared service, finish active Codex turns and confirm the reconnection. Setup saves the previous CLI preference.
7. Reload the same window if prompted. Then select **Mostra accesso telefono (QR)** (Show phone access QR) and scan the code with your phone.

The extension verifies that the public address reaches this installation before displaying the QR code. Keep your Mac online and the service running while you use it from your phone. Treat the QR code like a password.

Cloudflare Quick Tunnels require no Cloudflare account. A temporary hostname can change when the tunnel restarts, and service availability can vary. Use your own HTTPS tunnel if you need a stable address. [Cloudflare Quick Tunnel documentation](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

## Features

- Browse recent chats, switch threads, create a chat with an optional title, and archive a chat.
- Send messages and receive replies from the same Codex instance used on the Mac.
- Select a model, reasoning level, and approval mode according to what the native session supports.
- Upload photos, videos, and documents. Remove them before sending or keep them with the message. Limits are 8 MiB per file, 10 attachments per message, and 256 MiB of local attachment storage.
- Convert HEIC and HEIF images to PNG locally on macOS for image input, while keeping the originals.
- Use light or dark mode, compact panels, the phone keyboard, and optional dictation. Dictation depends on the browser and adds text to the draft for you to send.
- Rotate the phone access key to revoke older links without deleting chats.
- Disconnect a client, restore the original VS Code preference, or stop the shared service once active turns finish.

## Interface and access

The mobile interface starts in English. The language picker offers ten languages and remembers your choice. Approval cards show the reason and expandable details. Approvals resolved on the Mac disappear when the phone refreshes.

The browser remembers access for one year using an HttpOnly, SameSite=Strict cookie with the Secure flag over HTTPS. The bridge stores a token fingerprint in private local storage. Signing out revokes the current device's session. Rotating the access key revokes earlier sessions. Browsers that support password saving can offer to save a manually entered access key.

Run `python3 strumenti/genera-lingue.py` to regenerate the local translation catalogs after editing the translations.

## Data and access boundaries

Each installation generates its own access key and uses private local storage provided by VS Code. The tunnel provider carries remote traffic. The project makes no claim of end-to-end encryption against that provider.

Phone access covers the chats explicitly selected on the Mac and chats created through the same installation. Setup checks the local file and workspace before permitting access. If a selected file moves or is replaced, select it again. The bridge records locally created threads so that a new chat can be recognized before Codex writes its history file. A timeout does not trigger an automatic resend.

Private storage protects files from other operating-system users. Programs running as the same user may be able to access it. **Full access** grants the permissions available in the native session. If you disclose the QR code, rotate the access key.

Setup preserves an unrecognized custom CLI preference. To change the Codex directory or workspace, disconnect or restore the previous setup first. If you know the Unix socket for a running local service, **Collegamento manuale avanzato** (Advanced manual connection) lets you select it explicitly. The bridge checks the socket, its private directory, and its owner. Select it again if the service replaces the socket.

## Development and packaging

Building and testing require Python 3.9 or later, Node.js 20 or later, and `vsce`. The installed extension runs in the VS Code Extension Host and uses its runtime. The Python configurator is an alternative command-line tool with separate local data.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
python3 -m unittest discover -s tests
python3 tools/release_audit.py
python3 tools/package.py --vsce /path/to/vsce
```

Run `npm run test:browser` for Chromium checks with Chrome. Set `PHONE_BRIDGE_ENGINE=webkit` to use Playwright's installed WebKit browser. These checks use synthetic data. The VSIX build starts from the release manifest and packages code, interface files, documentation, and production dependencies with their licenses.

## Verification and limits

The suite covers 87 automated checks, including local isolation, HTTP requests, attachments, permissions, process management, recovery, and reconnection. Chromium and WebKit were tested at mobile viewport sizes. An earlier build completed sending and receiving messages with attachments on an iPhone. Dictation was simulated in the browser tests.

[Verification and limits](docs/VERIFICHE.md) · [Architecture](docs/TRASPORTO.md) · [VS Code extension](docs/ESTENSIONE.md) · [Distribution](docs/DISTRIBUZIONE.md) · [Scope](docs/SPECIFICA.md)

## License

Codex to Phone is available under the GNU General Public License version 3 only (`GPL-3.0-only`). See [LICENSE](LICENSE) for the full terms. The software is provided without warranty to the extent permitted by the license. Dependencies retain their own licenses and notices.
