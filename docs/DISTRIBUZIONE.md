# Distribuzione e dati

La sorgente destinata a GitHub comprende solo i file di `release-manifest.json`: codice generalizzato, documentazione, configurazione d’esempio vuota e test sintetici. Non deriva dalla copia di una directory privata o della sua cronologia Git.

`runtime`, storage VS Code, profili, chiavi, token, database, allegati, ricevute di identità, log, screenshot, cache e backup non sono materiali di distribuzione. `.gitignore` e `.vscodeignore` riducono le inclusioni accidentali; non eliminano dati già entrati in Git.

## Verifiche

`tools/release_audit.py` controlla manifest, collegamenti simbolici, alcuni indicatori comuni di dati privati e file Git fuori elenco. Non è una certificazione di assenza di segreti e non revisiona tutti gli oggetti Git.

`tools/package.py` costruisce da copia pulita, installa dal lockfile, esegue i test e verifica le voci del VSIX. Il pacchetto include solo manifest, README, documentazione, sorgenti runtime, interfaccia, icona e dipendenze di produzione. Test, Playwright, moduli di sviluppo, configurazioni operative e binari Codex/Cloudflare restano esclusi.

Prima di pubblicare vanno verificati account/repository, cronologia raggiungibile, pacchetto finale, licenza e dipendenze. Il publisher di sviluppo non rappresenta un account verificato.

## Dipendenze

`ws` 8.23.1 e `qrcode` 1.5.4 sono fissati nel lockfile; i pacchetti inclusi mantengono le proprie licenze. Playwright è solo di sviluppo.

Cloudflared 2026.11.2 è scaricato, su scelta dell’utente, dagli asset ufficiali Cloudflare con SHA-256 distinto per Intel/Apple Silicon. Non è incorporato nel VSIX. Un checksum errato blocca l’installazione. È possibile selezionare una propria copia già installata.

Fonti: [release Cloudflare](https://github.com/cloudflare/cloudflared/releases/tag/2026.11.2), [Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

La licenza scelta è GNU GPLv3 soltanto (`GPL-3.0-only`); il testo completo `LICENSE` è incluso nei sorgenti e nel VSIX. Il publisher indicato nel manifest serve all’installazione manuale del VSIX. Nessuna promessa di assenza assoluta di vulnerabilità o disponibilità del provider.
