# Project scope

Codex to Phone lets a person continue working with the Codex session on their own computer from a phone browser. The connection settings, access key, chat selection, and attachments belong to that installation.

## Supported platform

macOS, VS Code desktop, and the official Codex extension with an existing ChatGPT session. Distribution is through a VSIX file. Windows, Linux, remote profiles, Marketplace distribution, and additional authentication in front of the tunnel are outside this release's scope.

## Setup flow

Choose the workspace and local Codex service, select the chats to share, and configure a temporary or personal tunnel. If setup prepares a new shared service, finish active turns and reload the same window when prompted. The extension validates the destination before showing the QR code.

The example configuration is empty. Each setup generates a new key. The HTTPS URL must reach the intended local service.

## Acceptance checks

- Separate installations keep independent keys, chats, and files.
- Requests need valid authentication and access is restricted to the selected local workspace and threads.
- Timeouts do not replay changes. A delivery found in the native history can confirm an earlier send.
- A tunnel interruption leaves local Codex work available.
- Restore preserves settings that the user has changed independently.
- A clean build excludes private runtime data.
- Browser simulation, a synthetic service, the real Codex service, and physical iPhone testing are tracked separately.
