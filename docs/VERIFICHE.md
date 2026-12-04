# Verification and limits

Version 0.0.9 supports light and dark themes, ten languages, remembered browser access, and synchronization of preferences with local Codex. Setup requires macOS, VS Code desktop, and a working Codex installation.

A clean setup was tested in an isolated VS Code profile, covering local service discovery, the temporary tunnel, and QR generation. An earlier build completed sending and receiving messages with attachments on an iPhone. The v0.0.9 interface was tested with Chromium and WebKit at mobile viewport sizes, using simulated dictation.

Each installation can share selected existing chats or start with only new ones. It generates its own key and uses its own tunnel. A temporary tunnel may need a retry. Store the QR code as you would a password.

The package includes production code and dependencies. Local accounts, settings, chats, and files generated during use stay outside the distribution.
