# Architettura

```text
VS Code → launcher stdio → socket Unix → Codex condiviso
                                  ↑
telefono HTTPS → tunnel → HTTP su loopback → client RPC
```

## Componenti

- `config.cjs`, `setup.cjs`: validazione, chiave per installazione e configurazione privata.
- `session.cjs`: verifica del protocollo locale tramite stdio, senza lettura dell’account o login.
- `service.cjs`: processo nativo posseduto dal gestore, sessione/workspace espliciti, lock esclusivo; nessun arresto tramite PID da file.
- `ownership.cjs`: recupero dei lock con verifica di UID, PID e data di nascita del processo; nessun kill da file PID, file sostituiti preservati.
- `supervisor.cjs`: processo persistente, controllo tramite socket privato e nonce; sopravvive alla chiusura dei client.
- `connection.cjs`: JSON-RPC via WebSocket su Unix, timeout senza replay, rifiuto predefinito delle richieste interattive.
- `cli.cjs`: adattatore del client Mac alla stessa istanza, blocco dei cambi di autenticazione e ricevuta dopo l’inizializzazione nativa.
- `routing.cjs`: launcher quotato e ripristino della sola preferenza globale, preservando modifiche esterne.
- `tunnel.cjs`, `dependencies.cjs`: tunnel isolato per installazione, download Cloudflare fissato con checksum, recupero del tunnel senza fermare Codex.
- `pairing.cjs`: prova HMAC dell’indirizzo remoto prima di mostrare il collegamento privato.
- `web/chat.cjs`, `web/server.cjs`: autorizzazione per installazione locale/workspace, API private, ricevute di invio e file.
- `web/static`: interfaccia mobile; nessuna conversazione inclusa.

## Confini

Socket e storage privati dello stesso UID; alias nativo macOS verificato con hash deterministico e proprietà della directory. Nessuna porta TCP pubblica di Codex. Il server HTTP è solo su `127.0.0.1`; il tunnel fornisce HTTPS. Host/Origin ammessi esplicitamente, bearer forte, risposte senza cache e CSP restrittiva.

Le chat sono ammesse soltanto tramite selezione esplicita di file locali o ricevuta di creazione con UUID dell’installazione. `local-scope.cjs` verifica lo storage, la cartella Codex e il workspace; `local-selection.cjs` controlla ID, percorso, proprietà e identità del file. Nessuna richiesta all’account per filtrare o autorizzare le chat.

Il telefono non può usare un’altra installazione con la propria chiave. I cambi di autenticazione non sono esposti dal ponte. Le approvazioni native supportate sono mostrate alla sola chat autorizzata e non accettate automaticamente.

Il servizio usa il contratto app-server sperimentale del Codex installato. Il riconoscimento delle chat vuote, i metadati e le impostazioni vengono verificati contro il servizio, non dedotti da simulazioni. Un aggiornamento incompatibile deve fallire in modo gestito, senza usare una lista di autorizzazioni obsoleta.

Riferimento: [protocollo app-server ufficiale](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md).
