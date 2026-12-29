---
title: Client IA (MCP)
description: Consente a un client IA come Claude Code di usare i dispositivi mostrati dalla pagina e di eseguire il debug delle loro pagine H5, tramite il server MCP del gateway.
sourceHash: 8cc93ceb9ee7
---

`droidpier mcp` connette un client IA che supporta il Model Context Protocol (MCP), come Claude Code, al gateway. Il client può quindi usare i dispositivi mostrati dalla pagina: fare screenshot, toccare, scorrere, digitare e premere tasti, leggere i log e gli appunti, ed eseguire il debug delle pagine H5 (elencarle, eseguire JavaScript in una di esse, leggerne la console).

Il client passa attraverso il gateway invece di aprire una propria connessione di debug. Questo è importante nei simulatori iOS: WebKit consente a un solo debugger per volta di collegarsi a una pagina, quindi uno strumento separato (come iwdp) e la console H5 della pagina si escludono a vicenda. Attraverso il gateway, il client IA e la console H5 condividono una sola connessione.

## Cosa serve {#what-you-need}

- Il gateway in esecuzione, in background (`droidpier start`) o in una finestra del Terminale. Il gateway in background si aggiorna da solo; MCP richiede una versione pubblicata il 2026-11-24 o successiva, e gli strumenti che agiscono sullo schermo ne richiedono una pubblicata il 2026-12-29 o successiva. Esegui di nuovo il comando di installazione per aggiornare un gateway che gira in una finestra del Terminale.
- La pagina aperta, che mostra i dispositivi che vuoi che il client usi.

## Aggiungilo al tuo client {#add-it-to-your-client}

In Claude Code, aggiungilo una sola volta:

```sh
claude mcp add droidpier -- droidpier mcp
```

Avvia poi una nuova sessione di Claude Code: gli strumenti appaiono come `mcp__droidpier__…`.

Gli altri client usano un server che si esegue come comando e comunica tramite input e output standard. Fornisci il percorso completo dell'eseguibile, poiché un'app avviata dal Dock potrebbe non avere `~/.local/bin` nel suo `PATH`:

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<tu>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

Se il gateway gira su un'altra porta, aggiungila: `droidpier mcp --port 7310`.

## Gli strumenti {#the-tools}

| Strumento | Cosa fa |
|---|---|
| `list_devices` | I dispositivi mostrati dalla pagina, uno per riquadro quando sono affiancati: id, nome, piattaforma (`android` o `ios`), tipo, dimensione schermo in pixel, rotazione e quale è selezionato. |
| `device_status` | Lo stesso per un solo dispositivo. |
| `screenshot` | Lo schermo del dispositivo come immagine PNG, con la sua dimensione in pixel. Con `device` impostato su `all`, un'immagine per ogni dispositivo mostrato dalla pagina, ognuna con il suo nome, per confrontarle. |
| `tap` | Tocca una posizione. Un `durationMs` superiore a 500 è una pressione prolungata. |
| `swipe` | Scorre da una posizione a un'altra, ad esempio per far scorrere un elenco. |
| `type_text` | Digita del testo nel campo attivo. Sui simulatori iOS, e per il testo che la tastiera non può digitare, come il cinese, lo incolla tramite gli appunti del dispositivo e sostituisce ciò che contenevano. |
| `press_key` | Preme un tasto: `GoBack`, `GoHome`, `AppSwitch`, `Power`, i tasti del volume, `Enter`, `Backspace`, i tasti freccia e pochi altri. I simulatori iOS non hanno tasti del volume. |
| `rotate` | Ruota il dispositivo di 90°, in senso orario a meno che `direction` sia `left`. I telefoni seguono il proprio sensore e non possono essere ruotati. |
| `get_clipboard`, `set_clipboard` | Legge e scrive il testo negli appunti del dispositivo. |
| `read_logs` | I log più recenti del dispositivo (logcat su Android, il log di sistema sui simulatori iOS), filtrati per `app`, `level` minimo, `text` e `tag`; 200 righe a meno che `limit` indichi altrimenti, 1000 al massimo. |
| `list_pages` | Le pagine H5 su quel dispositivo, ognuna con un valore `page`, titolo, indirizzo, app e se è in primo piano. |
| `evaluate` | Esegue un'espressione JavaScript in una pagina e restituisce il risultato come JSON. Attende una promise. Se l'espressione genera un errore, lo strumento fallisce con quell'errore. |
| `console_logs` | L'output della console e gli errori non catturati di una pagina. La raccolta inizia la prima volta che uno strumento usa quella pagina; sui simulatori iOS include anche i messaggi registrati in precedenza. Conserva gli ultimi 500. Passa il valore `next` della risposta precedente come `since` per ottenere solo le nuove righe. |

`evaluate` e `console_logs` usano il valore `page` di `list_pages`. Senza di esso usano la pagina in primo piano; se ci sono più pagine in primo piano, falliscono ed elencano le pagine tra cui scegliere.

### Toccare e scorrere {#tapping-and-swiping}

`tap` e `swipe` accettano posizioni in pixel dell'ultimo screenshot del dispositivo, quindi il client fa prima uno `screenshot`. Uno schermo grande viene ridotto a un massimo di 1568 pixel sul lato lungo: un client IA riduce da sé un'immagine più grande, e le posizioni che poi indica non corrisponderebbero più all'immagine che ha ricevuto. La risposta di `screenshot` indica la dimensione dell'immagine.

Dopo che il dispositivo è stato ruotato, o che un pieghevole ha cambiato schermo, lo screenshot precedente non corrisponde più. `tap` e `swipe` allora falliscono e chiedono un nuovo screenshot invece di toccare il punto sbagliato.

## Quale dispositivo e quali pagine {#which-device-and-which-pages}

Gli strumenti usano i dispositivi mostrati dalla pagina. Ogni strumento tranne `list_devices` accetta un `device`: un id o un nome da `list_devices`. Senza di esso, lo strumento usa il dispositivo selezionato: l'unico dispositivo mostrato dalla pagina oppure, con più dispositivi [affiancati](/it/docs/guides/devices/), quello su cui hai fatto clic per ultimo. Per usare un dispositivo che la pagina non mostra, selezionalo o aggiungilo nella pagina. Senza nessuna pagina aperta, usano l'ultimo dispositivo a cui si è connesso il gateway, e lo segnalano quando non ce n'è nessuno.

Le pagine sono quelle che il dispositivo consente a un debugger di vedere:

- Su emulatori e telefoni Android: schede Chrome e WebView di app che abilitano il debug WebView.
- Su simulatori iOS: schede Safari e `WKWebView` che impostano `isInspectable` (iOS 16.4 e successivi).

## Vedere quale sessione IA usa un dispositivo {#seeing-which-ai-session-uses-a-device}

Mentre un client IA usa un dispositivo, la pagina mostra la sessione sopra quel dispositivo: un'icona a forma di robot e un nome come `claude-code · my-app`, cioè il client e la cartella in cui è in esecuzione. Due sessioni su uno stesso dispositivo vengono elencate entrambe, ed è così che ti accorgi che due di esse si ostacolano a vicenda.

Il contrassegno scompare quando il client si disconnette, o dieci minuti dopo l'ultima volta che ha usato quel dispositivo. Consultare solo l'elenco dei dispositivi non conta come uso di un dispositivo.

## Usarlo accanto alla console H5 {#using-it-next-to-the-h5-console}

Il client IA e la console H5 della pagina possono eseguire il debug della stessa pagina contemporaneamente. Ciò che il client registra appare anche nella console H5.

Quando apri o chiudi la console H5 su una pagina del simulatore iOS che il client usa anch'esso, il gateway riapre la connessione di debug della pagina in modo che la console parta pulita senza lasciare nulla indietro (come una pausa prima del caricamento della pagina successiva). Una chiamata a uno strumento in esecuzione in quel momento fallisce; il client può rieseguirla.

Quando il gateway si riavvia, ad esempio per aggiornarsi, `droidpier mcp` continua a girare e si riconnette quando il gateway torna, per un massimo di un minuto. Una chiamata in esecuzione in quel momento fallisce.

## Sicurezza {#security}

`droidpier mcp` raggiunge il gateway tramite un socket Unix, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Solo il tuo utente macOS può aprire la sua cartella. Il gateway non apre nessuna porta di rete per esso, e le pagine web non possono raggiungerlo.

Qualsiasi programma che gira con il tuo utente può usare il socket, come potrebbe eseguire direttamente `adb` o `simctl`. Un client con questi strumenti può toccare e digitare qualsiasi cosa sui tuoi dispositivi ed eseguire qualsiasi JavaScript nelle loro pagine H5, incluse le app e le pagine in cui hai effettuato l'accesso. La pagina non chiede conferma prima che uno strumento agisca. Abilita gli strumenti nel tuo client nello stesso modo in cui abiliti altri strumenti che eseguono codice.

Vedi [Sicurezza](/it/docs/reference/security/) per il resto del gateway.

## Risoluzione dei problemi {#troubleshooting}

| Problema | Cosa fare |
|---|---|
| `droidpier mcp` termina perché il gateway non è in esecuzione | Avvia il gateway con `droidpier start`, poi riconnetti il client. |
| Gli strumenti dicono che nessun dispositivo è connesso | Apri la pagina e seleziona un dispositivo. |
| `tap` o `swipe` chiede uno screenshot | Fai prima uno `screenshot` di quel dispositivo, e di nuovo dopo che è stato ruotato. |
| Uno strumento dice che il dispositivo non è nella pagina | Aggiungi il dispositivo alla pagina, oppure ometti `device` per usare quello selezionato. |
| Uno strumento non riesce a trovare una pagina | Esegui di nuovo `list_pages`: le pagine compaiono e scompaiono man mano che le app le aprono e chiudono. |
| Uno strumento va in timeout su una pagina iOS | La pagina potrebbe essere in pausa nel debugger, ad esempio a un breakpoint nella console H5. Riprendi l'esecuzione da lì. |
