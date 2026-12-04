# VS Code extension

The **Telefono** (Phone) sidebar provides the main commands. This release supports a trusted local workspace in VS Code desktop on macOS with an existing session in the official Codex extension.

| Command as shown | What it does |
| --- | --- |
| Avvia configurazione guidata | Starts guided setup for the workspace, local Codex installation, and tunnel. |
| Configura collegamento | Saves the basic connection settings and preserves an existing configuration. |
| Controlla configurazione | Checks local settings and whether Codex is installed. |
| Collega servizio locale | Connects this client to the configured local service. |
| Mostra accesso telefono (QR) | Checks the public address and generates the QR code locally. |
| Scollega servizio locale | Disconnects this client while leaving the shared service available. |
| Rigenera accesso telefono | Rotates the access key and revokes previous access while retaining chats. |
| Ripristina collegamento originale | Restores the preference managed by the bridge and preserves other user changes. |
| Termina servizio condiviso | Stops the configured instance after confirmation when there are no active turns. |

## Local data

The extension uses `globalStorageUri/runtime` for settings, the access key, service state, connection and delivery records, and attachments. The runtime directory uses mode 700 and sensitive files use mode 600. This data stays outside the distribution and is not synchronized.

Setup verifies that the selected Codex directory belongs to the current user and that other users cannot write to it. It checks the local protocol and authorizes chats using explicit file selection and local creation records.

Preparing a new shared service can change the global `chatgpt.cliExecutable` preference after local confirmation. Setup asks you to finish active turns first. It preserves an unrecognized custom CLI setting. Restore checks that the current value is still the one set by the bridge.

## Testing

Tests use simulated VS Code APIs for cancellation and failure paths. Extension activation, commands, and the setup panel have also been checked in a real Extension Host. Use a separate test profile when exercising installation and routing.

[VS Code commands](https://code.visualstudio.com/api/extension-guides/command) · [Extension storage](https://code.visualstudio.com/api/extension-capabilities/common-capabilities) · [Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust)
