# Specifica MVP

## Obiettivo

Un progetto pubblico installabile da GitHub che permetta a ciascuna persona di continuare dal telefono il lavoro con il proprio Codex. Nome, account, chiavi, URL, chat e allegati appartengono esclusivamente alla sua installazione.

## Prima piattaforma

macOS con VS Code desktop e Codex ufficiale già collegato a ChatGPT. Interfaccia web mobile; distribuzione VSIX. Windows/Linux, Marketplace, profili remoti e sistemi di autenticazione aggiuntivi davanti al tunnel richiedono implementazione/prove dedicate.

## Flusso

Configurazione guidata → workspace → sessione riconosciuta → tunnel temporaneo o personale → instradamento condiviso → ricarica della stessa finestra a turni terminati → verifica dell’aggancio Mac e dell’indirizzo → QR → chat mobile.

La configurazione pubblica di esempio resta vuota. Ogni installazione genera una chiave nuova. Un URL da solo non collega un computer: deve instradare verso il servizio locale corretto.

## Funzioni richieste

Chat recenti e scorribili, creazione con nome facoltativo, archiviazione, invio e storico, allegati realmente associati, modello/livello/modalità nativi, approvazioni circoscritte alla chat, temi chiaro/scuro, pannelli compatti, tastiera nativa e dettatura senza invio automatico.

## Criteri di verifica

- Due installazioni sintetiche non condividono chiavi, chat o file.
- Account/workspace vengono rivalidati; richieste non autenticate non leggono o modificano dati.
- Timeout non ripetono mutazioni; una conferma nella cronologia può riconciliare una risposta di invio persa.
- Il tunnel può interrompersi senza fermare il lavoro locale.
- Il ripristino non sovrascrive preferenze cambiate dall’utente.
- Il pacchetto è costruibile da una copia pulita e non contiene dati operativi.
- Simulazione mobile, servizio sintetico, Codex reale e prova fisica iPhone sono evidenze distinte.

Pubblicazione finale condizionata a destinazione GitHub verificata, licenza scelta e revisione del pacchetto. Nessun servizio a consumo viene attivato dalla preparazione.
