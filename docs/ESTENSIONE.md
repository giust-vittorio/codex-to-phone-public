# Estensione VS Code

## Comandi

| Comando | Effetto |
| --- | --- |
| Avvia configurazione guidata | Nome/workspace, sessione esistente, identificativo locale dell’installazione, tunnel e instradamento condiviso. |
| Configura collegamento | Compila soltanto i dati di base; conserva una configurazione già esistente. |
| Controlla configurazione | Verifica dati locali e presenza del client Codex. |
| Collega servizio locale | Riusa o avvia il supervisore configurato e collega questo client. |
| Mostra accesso telefono (QR) | Richiede il client Mac agganciato e verifica dell’indirizzo pubblico; genera il QR localmente. |
| Scollega servizio locale | Scollega questo client; supervisore e telefono restano attivi. |
| Rigenera accesso telefono | Nuova chiave, vecchi accessi revocati; chat conservate. |
| Ripristina collegamento originale | Ripristina la sola preferenza posseduta dal ponte, senza sovrascrivere modifiche dell’utente. |
| Termina servizio condiviso | Ferma l’istanza configurata dopo conferma; rifiuta l’arresto se rileva turni attivi. |

La sezione Telefono nella barra laterale offre i collegamenti principali. Il prodotto richiede macOS desktop, workspace attendibile e sessione ChatGPT già collegata nel client ufficiale. Non supporta Remote SSH, workspace virtuali o il browser-only Extension Host.

## Dati locali

Lo storage `globalStorageUri/runtime` contiene configurazione, chiave, profilo della sessione, stato del supervisore, ricevuta di aggancio Mac, ricevute di creazione/invio e allegati. Directory 700 e file sensibili 600. Questi dati non vengono sincronizzati o inclusi nella distribuzione.

Il profilo Codex preesistente rimane al suo posto: è selezionato esplicitamente, verificato per proprietà e assenza di scrittura da altri utenti, senza cambiarne i permessi. La verifica controlla soltanto il protocollo locale senza `account/read` o login. Le chat sono autorizzate tramite selezione esplicita dei file e ricevute dell’installazione, senza richiedere metadati dell’account.

Il cambio della preferenza globale `chatgpt.cliExecutable` richiede una conferma locale a turni terminati. Un CLI già personalizzato e non riconosciuto resta intatto. Il ripristino controlla che il valore attuale sia ancora quello gestito dal ponte.

## Verifiche

API VS Code simulate per i casi di errore e annullamento; Extension Host reale per attivazione/comandi e pannello iniziale. Le verifiche del server e dei processi sono separate dalle prove della UI. I test non devono modificare il profilo operativo dell’utente.

Riferimenti ufficiali: [comandi](https://code.visualstudio.com/api/extension-guides/command), [storage](https://code.visualstudio.com/api/extension-capabilities/common-capabilities), [Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust).
