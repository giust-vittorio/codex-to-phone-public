# Codex to Phone

Un’estensione VS Code per continuare dal browser del telefono il lavoro con la propria sessione Codex sul proprio Mac. Progetto indipendente e non ufficiale, non affiliato a OpenAI.

**Stato: Anteprima 0.0.9 con interfaccia aggiornata. La procedura guidata è stata verificata in un profilo pulito di VS Code su macOS.** Nome e publisher di sviluppo provvisori; distribuzione tramite GitHub Releases. Non è richiesta un’installazione dal Marketplace. Il progetto non contiene account, credenziali, cronologie o indirizzi di un’altra installazione.

## Avvio guidato

1. Scarica il VSIX dalla sezione **Releases** o costruiscilo localmente seguendo questa guida. Installalo con **Extensions: Install from VSIX**. Richiesti macOS e VS Code desktop, con l’estensione Codex già installata e una propria sessione ChatGPT già collegata dal client ufficiale.
2. Apri la sezione **Codex to Phone → Telefono** e scegli **Configura collegamento**.
3. Scegli nome, workspace e, se ne hai già uno, indirizzo HTTPS. Per il collegamento temporaneo puoi lasciare vuoto l’indirizzo.
4. Scegli **Usa Codex di questo computer → Collega Codex aperto su questo Mac**. Il servizio viene cercato automaticamente, senza account o percorsi da digitare. Scegli poi le chat locali da rendere disponibili, oppure parti dalle sole chat nuove. Se non è disponibile un servizio condivisibile, la procedura propone di prepararlo senza nuovi login.
5. Scegli il tunnel: download gratuito e verificato di `cloudflared`, copia già installata oppure tunnel HTTPS personale con porta locale fissa.
6. Con un servizio già trovato il collegamento VS Code resta invariato e non serve ricaricare. Solo se scegli di preparare un nuovo servizio condiviso: termina i turni e conferma la riconnessione; la preferenza precedente viene conservata.
7. Se richiesta, ricarica la stessa finestra; poi scegli **Mostra accesso telefono (QR)** e scansiona il QR dal telefono.

Il QR compare dopo l’aggancio effettivo del client Mac e dopo una prova crittografica dell’indirizzo pubblico. La chiave non viene inviata a un indirizzo non verificato. Il Mac e il servizio devono restare disponibili; non funziona a computer spento o senza connessione.

I Quick Tunnel non richiedono un account Cloudflare, ma sono temporanei, cambiano hostname al riavvio e non hanno garanzia di disponibilità. Per un indirizzo stabile configura il tuo tunnel HTTPS. [Documentazione Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

## Funzioni

- Chat recenti, cambio chat, creazione con nome facoltativo “Nuova chat” e archiviazione.
- Messaggi e risposte della stessa istanza Codex condivisa con il computer.
- Modello, livello e tre modalità di approvazione, secondo le capacità della sessione nativa.
- Foto, video e documenti caricati realmente, rimovibili dalla bozza e associati all’invio. Limite 8 MiB per file, 10 allegati per messaggio e 256 MiB di archivio locale degli allegati. Gli allegati già inviati vengono conservati.
- HEIC/HEIF convertiti localmente in PNG su macOS per l’input immagini; originali conservati.
- Temi chiaro/scuro, pannelli compatti, tastiera del telefono e dettatura senza invio automatico. La disponibilità vocale dipende dal browser; l’animazione audio usa il segnale acquisito, senza simulare misurazioni.
- Rigenerazione dell’accesso dal computer: i vecchi collegamenti smettono di funzionare senza cancellare le chat.
- Scollegamento del singolo client, ripristino della preferenza originale e arresto del servizio con controllo dei turni attivi.

## Interfaccia e accesso

- Temi chiaro e scuro con pannelli compatti, nucleo azzurro animato e messaggi con enfasi in grassetto.
- Inglese alla prima apertura. Il selettore iniziale offre dieci lingue e ricorda la scelta sul dispositivo.
- Il browser ricorda l’accesso per un anno tramite cookie HttpOnly e SameSite=Strict, con Secure su HTTPS. Il ponte conserva soltanto l’impronta del token nello storage privato. Esci revoca la sessione del dispositivo. Rigenerare la chiave invalida le sessioni precedenti.
- Il QR usa la chiave generata dall’installazione. Il browser può proporre di salvare una chiave inserita a mano quando supporta questa funzione.
- Le richieste di approvazione mostrano motivazione, dettagli espandibili e azioni uniformi. Una richiesta risolta sul Mac scompare al successivo aggiornamento della chat.

Per rigenerare i cataloghi locali dopo una traduzione esegui `python3 strumenti/genera-lingue.py`.

## Dati e confini

Ogni installazione genera una propria chiave e salva i dati nello storage locale privato fornito da VS Code. Non esiste un archivio centrale dell’autore. Il traffico esterno transita dal provider del tunnel scelto: non viene dichiarata cifratura end-to-end rispetto a quel provider.

La vista del telefono legge soltanto i file selezionati sul Mac e le chat create dallo stesso collegamento. Anche se un’altra conversazione ha identico account e workspace, resta fuori dalla selezione. Collegamenti CLI già personalizzati vengono preservati, senza migrazioni forzate. Per cambiare cartella Codex o workspace ripristina prima il collegamento originale.

La cronologia selezionata deve corrispondere al workspace e al file locale scelto. Un file spostato o sostituito richiede una nuova selezione. Le chat vuote appena create dal ponte hanno una ricevuta locale di provenienza, perché Codex può scrivere la cronologia solo in seguito. Errori o timeout non causano reinvii automatici.

Lo storage privato dell’estensione protegge dagli altri utenti del sistema operativo; non protegge da programmi ostili eseguiti con gli stessi privilegi dell’utente. La modalità “Accesso completo” concede le capacità native selezionate dall’utente: custodisci il QR e rigenera l’accesso se viene divulgato.

## Sviluppo e pacchetto

Python 3.9+, Node.js 20+ e `vsce` gratuito sono richiesti per sviluppo/costruzione. L’estensione installata usa l’Extension Host di VS Code e non richiede un’installazione separata di Python o Node.js. Il configuratore Python resta un’utilità alternativa da riga di comando con dati separati.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
python3 -m unittest discover -s tests
python3 tools/release_audit.py
python3 tools/package.py --vsce /percorso/al/binario/vsce
```

`npm run test:browser` richiede Chrome per i controlli Chromium; `PHONE_BRIDGE_ENGINE=webkit` seleziona WebKit installato per Playwright. Le prove creano soltanto dati sintetici. La costruzione VSIX parte da una copia pulita del manifest e include soltanto codice, interfaccia, documentazione e dipendenze runtime con le rispettive licenze. Non include profili, log, test, cache, configurazioni operative o binari Codex/Cloudflare.

## Verifiche e limiti

La suite comprende 87 test automatici (74 Node, 13 Python) e copre isolamento A/B, richieste HTTP, account/workspace, file, permessi, processi, ripristino, errori e riconnessione. Chromium e WebKit sono controllati con dimensioni mobili; questo non equivale a una prova fisica su iPhone.

Sul Codex reale sono stati verificati account, elenco, cronologia, creazione di chat tecniche vuote, modello, livello, modalità e archiviazione. Nessun messaggio di prova è stato elaborato da un modello reale in questa revisione. Le risposte nei test completi sono sintetiche. Selettori e riconoscimento vocale fisici su iPhone restano da verificare.

[Verifiche e limiti](docs/VERIFICHE.md) · [Architettura](docs/TRASPORTO.md) · [Estensione](docs/ESTENSIONE.md) · [Distribuzione](docs/DISTRIBUZIONE.md) · [Specifica](docs/SPECIFICA.md)

## Licenza

Codex to Phone è distribuito sotto GNU General Public License versione 3 soltanto (`GPL-3.0-only`). Consulta il testo completo in [LICENSE](LICENSE).

Puoi usare, modificare e distribuire il software, anche commercialmente. Quando distribuisci versioni derivate, devi rispettare la GPLv3 e fornire ai destinatari i sorgenti corrispondenti secondo i suoi termini. Il software è fornito senza garanzia, nei limiti previsti dalla licenza. Le dipendenze mantengono i propri avvisi e licenze.

## Correzione collegamento locale — 0.0.5

Il configuratore verifica soltanto il protocollo locale (`initialize`/`initialized`), senza richieste `account/read`, login o conferme dell’account. Il motore ufficiale continua a utilizzare la sessione già presente sul computer: il ponte non rende Codex utilizzabile senza una sessione nativa valida.

Ogni installazione genera un UUID casuale in `installation.json` (0600), legato alle directory reali di storage, sessione e workspace tramite proprietà locale e identità dei file. Non usa MAC address, email o identificativi ChatGPT. Una copia in una directory diversa viene respinta. L’UUID organizza le autorizzazioni: non sostituisce la chiave di accesso dal telefono.

Solo cronologie scelte esplicitamente sul Mac e chat create da questa installazione sono ammesse. Verifica di ID, workspace, percorso reale, proprietario e identità del file prima delle operazioni; nessuna enumerazione dell’account. I vecchi file senza metadati dell’account sono supportati. Un file importato da un altro computer non è distinguibile automaticamente da uno originato qui: resta necessaria la selezione consapevole sul Mac.

I profili 0.0.4 non vengono convertiti silenziosamente: ripristinare il collegamento precedente e riconfigurare senza cancellare cronologie. La nuova versione non è stata installata sopra un ponte operativo e non ne modifica le preferenze.

## Riutilizzo di un servizio già attivo — 0.0.6

Nel configuratore si può scegliere “Riusa un servizio locale già attivo”, indicando il socket Unix del proprio Codex. Il ponte verifica directory privata, proprietario, tipo del socket e identità del file, poi esegue il solo handshake locale. Non cambia `chatgpt.cliExecutable`, non richiede reload e non avvia o arresta il motore originale. Se il socket viene sostituito richiede una nuova selezione sul computer. Questa modalità avanzata richiede un servizio locale già condivisibile; non scopre automaticamente socket o profili.

La selezione delle chat resta esplicita e locale. L’accesso telefonico mantiene la propria chiave e il proprio tunnel. Scollegare questa modalità chiude soltanto il ponte; il Codex originale resta attivo.

## Primo collegamento semplificato — 0.0.7

La scelta consigliata cerca i soli processi dell’utente macOS avviati dal binario dell’estensione ufficiale installata (incluse versioni precedenti ancora installate dopo un aggiornamento). Verifica il workspace effettivo del processo e che abbia aperto il database della cartella Codex scelta, poi controlla il socket privato ed esegue il solo handshake. Non cerca chat nell’account, non legge credenziali e non cambia il CLI durante la ricerca. Se trova più servizi chiede quale collegare. Se non trova un servizio verificabile propone la preparazione condivisa o l’annullamento, senza indovinare.

Il percorso della cartella Codex e quello del socket restano disponibili come impostazioni avanzate; non sono richiesti nel percorso standard. I processi senza evidenza verificabile del database locale, senza socket condivisibile o con permessi non privati non vengono collegati automaticamente. Il primo avvio completo da macchina pulita resta una verifica separata.
