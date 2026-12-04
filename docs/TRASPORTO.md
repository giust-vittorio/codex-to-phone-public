# Architecture

```text
VS Code → stdio launcher → Unix socket → shared Codex service
                              ↑
Phone HTTPS → tunnel → loopback HTTP → RPC client
```

## Components

- `config.cjs` and `setup.cjs` validate settings and create a unique installation key.
- `session.cjs` checks the local stdio protocol. `discovery.cjs` searches for a matching local service and `attachment.cjs` verifies its socket.
- `service.cjs` manages the native process when setup owns it. `ownership.cjs` validates process and file identity before recovering stale locks.
- `supervisor.cjs` persists across client disconnects and exposes local controls through a private socket and nonce.
- `connection.cjs` uses JSON-RPC over WebSocket on a Unix socket. Requests are not replayed after a timeout. Interactive requests require a handler.
- `cli.cjs` routes VS Code to the shared instance and records a native handshake. `routing.cjs` creates the launcher and restores the routing preference.
- `tunnel.cjs` and `dependencies.cjs` run an installation-specific tunnel and verify the pinned Cloudflare download.
- `pairing.cjs` verifies that the public address reaches the right installation using an HMAC challenge.
- `web/chat.cjs` and `web/server.cjs` scope the API to the local workspace and selected chats, and manage send receipts and attachments.
- `web/browser-sessions.cjs` stores token digests for remembered browser sessions. `web/static` provides the mobile interface.

## Access boundaries

The native Codex socket and storage belong to the same operating-system user. On macOS the bridge validates the native socket alias against its deterministic hash and checks ownership. The HTTP server listens on `127.0.0.1`. The tunnel provides HTTPS. Requests are subject to host, origin, and authentication checks. Responses use restrictive content security and cache policies.

A chat must come from an explicitly selected local file or have a creation record tied to this installation. `local-scope.cjs` checks the storage, Codex directory, and workspace. `local-selection.cjs` validates the chat ID, path, owner, and file identity. Supported approval requests are shown only in the authorized chat and require a decision.

The bridge uses the experimental app-server contract provided by the installed Codex version. If a Codex update breaks compatibility, the bridge should report the failure and require verification again. [Official app-server protocol](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md)
