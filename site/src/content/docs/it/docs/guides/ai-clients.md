---
title: Client IA (MCP)
description: Consente a un client IA come Claude Code di usare i dispositivi mostrati dalla pagina e di eseguire il debug delle loro pagine H5, tramite il server MCP del gateway.
sourceHash: 136152df9593
---

`droidpier mcp` connette un client IA che supporta il Model Context Protocol (MCP), come Claude Code, al gateway. Il client può quindi usare i dispositivi mostrati dalla pagina: leggere gli elementi sullo schermo e toccarne uno tramite il suo testo o il suo id, fare screenshot, scorrere, digitare e premere tasti, aprire link, avviare e chiudere app, leggere i log e gli appunti, ed eseguire il debug delle pagine H5 (elencarle, eseguire JavaScript in una di esse, leggerne la console).

Il client passa attraverso il gateway invece di aprire una propria connessione di debug. Questo è importante nei simulatori iOS: WebKit consente a un solo debugger per volta di collegarsi a una pagina, quindi uno strumento separato (come iwdp) e la console H5 della pagina si escludono a vicenda. Attraverso il gateway, il client IA e la console H5 condividono una sola connessione.

## Cosa serve {#what-you-need}

- Il gateway in esecuzione, in background (`droidpier start`) o in una finestra del Terminale. Il gateway in background si aggiorna da solo; MCP richiede una versione pubblicata il 2026-11-24 o successiva, e gli strumenti che agiscono sullo schermo ne richiedono una pubblicata il 2026-12-29 o successiva. `ui_tree`, il tocco tramite testo o id, `open_url`, `launch_app` e `terminate_app` sono arrivati dopo: se il tuo client non elenca `ui_tree`, il gateway è più vecchio. Esegui di nuovo il comando di installazione per aggiornare un gateway che gira in una finestra del Terminale.
- La pagina aperta, che mostra i dispositivi che vuoi che il client usi.
- Un client IA che supporta la versione `2026-07-28` di MCP. I client che conoscono solo versioni precedenti non possono connettersi: aggiorna il client.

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
| `name_session` | Dice in poche parole che cosa sta facendo questa sessione IA. La pagina lo mostra sopra i dispositivi usati dalla sessione. |
| `list_devices` | I dispositivi mostrati dalla pagina, uno per riquadro quando sono affiancati: id, nome, piattaforma (`android` o `ios`), tipo, dimensione schermo in pixel, rotazione e quale è selezionato. |
| `device_status` | Lo stesso per un solo dispositivo. |
| `screenshot` | Lo schermo del dispositivo come immagine PNG, con la sua dimensione in pixel. Con `device` impostato su `all`, un'immagine per ogni dispositivo mostrato dalla pagina, ognuna con il suo nome, per confrontarle. |
| `ui_tree` | Gli elementi sullo schermo, letti dalle informazioni di accessibilità senza screenshot: tipo, testo, id, posizione e se può essere toccato o è disabilitato. |
| `tap` | Tocca un elemento trovato tramite il suo `text` o il suo `id`, oppure una posizione indicata con `x` e `y`. Un `durationMs` superiore a 500 è una pressione prolungata. |
| `swipe` | Scorre da una posizione a un'altra, ad esempio per far scorrere un elenco. |
| `type_text` | Digita del testo nel campo attivo. Sui simulatori iOS, e per il testo che la tastiera non può digitare, come il cinese, lo incolla tramite gli appunti del dispositivo e sostituisce ciò che contenevano. |
| `press_key` | Preme un tasto: `GoBack`, `GoHome`, `AppSwitch`, `Power`, i tasti del volume, `Enter`, `Backspace`, i tasti freccia e pochi altri. I simulatori iOS non hanno tasti del volume. |
| `rotate` | Ruota il dispositivo di 90°, in senso orario a meno che `direction` sia `left`. I telefoni seguono il proprio sensore e non possono essere ruotati. |
| `open_url` | Apre un link sul dispositivo: un indirizzo web si apre in un browser, e un link proprio di un'app (come `myapp://page`) porta direttamente a quella pagina dell'app. |
| `launch_app`, `terminate_app` | Avvia un'app, o la porta in primo piano se è già in esecuzione, e chiude un'app. `app` è il nome del pacchetto su Android e il bundle id su iOS. Anche chiudere un'app che non è in esecuzione riesce. |
| `get_clipboard`, `set_clipboard` | Legge e scrive il testo negli appunti del dispositivo. |
| `read_logs` | I log più recenti del dispositivo (logcat su Android, il log di sistema sui simulatori iOS), filtrati per `app`, `level` minimo, `text` e `tag`; 200 righe a meno che `limit` indichi altrimenti, 1000 al massimo. |
| `list_pages` | Le pagine H5 su quel dispositivo, ognuna con un valore `page`, titolo, indirizzo, app e se è in primo piano. |
| `evaluate` | Esegue un'espressione JavaScript in una pagina e restituisce il risultato come JSON. Attende una promise. Se l'espressione genera un errore, lo strumento fallisce con quell'errore. |
| `console_logs` | L'output della console e gli errori non catturati di una pagina. La raccolta inizia la prima volta che uno strumento usa quella pagina; sui simulatori iOS include anche i messaggi registrati in precedenza. Conserva gli ultimi 500. Passa il valore `next` della risposta precedente come `since` per ottenere solo le nuove righe. |

`evaluate` e `console_logs` usano il valore `page` di `list_pages`. Senza di esso usano la pagina in primo piano; se ci sono più pagine in primo piano, falliscono ed elencano le pagine tra cui scegliere.

### Toccare un elemento tramite il suo testo o il suo id {#tapping-an-element-by-its-text-or-id}

`ui_tree` elenca gli elementi sullo schermo che hanno un testo, possono essere toccati o hanno un id. Ogni elemento ha:

- `type`: l'ultima parte del nome della classe su Android (`Button`, `TextView`), il ruolo di accessibilità su iOS (`Button`, `StaticText`).
- `text`: il testo che mostra. Su Android un pulsante a icona ha invece `desc` (la sua descrizione del contenuto). Su iOS un campo o un interruttore ha anche `value`, ciò che contiene in quel momento.
- `id`: il `resource-id` su Android, l'`accessibilityIdentifier` su iOS.
- `bounds`: sinistra, alto, destra e basso, negli stessi pixel di `screenshot`.
- `clickable` quando può essere toccato, e `disabled` quando è disabilitato.

`tap` con `text` o `id` tocca il centro di quell'elemento e risponde indicando quale elemento ha toccato. Per questo il client non ha bisogno di uno screenshot, e può verificare il testo sullo schermo nello stesso elenco.

- `text` deve essere esattamente uguale al `text`, al `desc` o al `value` dell'elemento. `id` deve essere esattamente uguale all'id; su Android basta la parte dopo `:id/`. Con entrambi, l'elemento deve corrispondere a tutti e due.
- Quando nessun elemento corrisponde, `tap` aspetta fino a 3 secondi che compaia, perché una pagina potrebbe essere ancora in fase di apertura. Quando non ce n'è ancora nessuno, o quando ne corrispondono diversi, `tap` non tocca. Fallisce ed elenca i candidati con le loro posizioni, così il client può indicare il testo esatto, aggiungere l'id o toccare una posizione.
- Un pulsante e il testo al suo interno, se dicono la stessa cosa, contano come un solo elemento.

Che cosa legge `ui_tree`:

- Su Android, `uiautomator` aspetta che lo schermo smetta di muoversi, quindi una chiamata richiede da 2 a 4 secondi circa, e uno schermo che continua a muoversi (un'animazione, un video) non può essere letto.
- Sui simulatori iOS, l'app in primo piano e gli avvisi di sistema, in circa un quarto di secondo. Nel simulatore non viene installato nulla.
- I giochi e gli altri schermi che disegnano tutto da sé non hanno elementi: lì usa `screenshot`. Per ciò che si trova dentro una pagina H5, `evaluate` vede di più.

Su iOS, la prima volta che un link apre un'app, il sistema chiede se aprirla. La domanda compare in `ui_tree`, e il client può toccare il suo pulsante **Apri** tramite il testo.

### Toccare e scorrere una posizione {#tapping-and-swiping}

`tap` con `x` e `y`, e `swipe`, accettano posizioni nei pixel dell'ultimo `screenshot` o `ui_tree` del dispositivo; entrambi usano gli stessi pixel, quindi il client chiama prima uno dei due. Uno schermo grande viene ridotto a un massimo di 1568 pixel sul lato lungo: un client IA riduce da sé un'immagine più grande, e le posizioni che poi indica non corrisponderebbero più all'immagine che ha ricevuto. Le risposte di `screenshot` e `ui_tree` indicano la dimensione.

Dopo che il dispositivo è stato ruotato, o che un pieghevole ha cambiato schermo, le posizioni precedenti non corrispondono più. `tap` e `swipe` allora falliscono e chiedono un nuovo `ui_tree` o `screenshot` invece di toccare il punto sbagliato.

## Quale dispositivo e quali pagine {#which-device-and-which-pages}

Gli strumenti usano i dispositivi mostrati dalla pagina. Ogni strumento tranne `list_devices` accetta un `device`: un id o un nome da `list_devices`. Senza di esso, lo strumento usa il dispositivo selezionato: l'unico dispositivo mostrato dalla pagina oppure, con più dispositivi [affiancati](/it/docs/guides/devices/), quello su cui hai fatto clic per ultimo. Per usare un dispositivo che la pagina non mostra, selezionalo o aggiungilo nella pagina. Senza nessuna pagina aperta, usano l'ultimo dispositivo a cui si è connesso il gateway, e lo segnalano quando non ce n'è nessuno.

Le pagine sono quelle che il dispositivo consente a un debugger di vedere:

- Su emulatori e telefoni Android: schede Chrome e WebView di app che abilitano il debug WebView.
- Su simulatori iOS: schede Safari e `WKWebView` che impostano `isInspectable` (iOS 16.4 e successivi).

## Vedere quale sessione IA usa un dispositivo {#seeing-which-ai-session-uses-a-device}

Mentre un client IA usa un dispositivo, la pagina mostra la sessione sopra quel dispositivo, accanto a un'icona a forma di robot, così puoi capire di quale delle tue sessioni IA si tratta:

- Ciò che la sessione dichiara di stare facendo, come `Controllare la pagina dei depositi`. Al client viene chiesto di indicarlo con `name_session` prima di usare un dispositivo; un client che non lo fa viene mostrato con il suo nome e la cartella in cui è in esecuzione, come `claude-code · my-app`. Una cartella temporanea o la tua cartella home viene omessa, perché non serve a distinguere le sessioni.
- L'ultima cosa che ha fatto su quel dispositivo, come `tap "Wealth"` o `screenshot`, e, dopo un minuto, quanti minuti fa, come `3m`. Confrontala con il passaggio in esecuzione nella tua sessione. Il testo digitato, gli script e la parte di un link dopo `?` non vengono mostrati.

Il titolo che il tuo client mostra per la sessione non arriva al gateway, quindi la pagina non può mostrarlo.

Due sessioni su uno stesso dispositivo vengono elencate entrambe, ed è così che ti accorgi che due di esse si ostacolano a vicenda.

Il contrassegno scompare quando il client si disconnette, o dieci minuti dopo l'ultima volta che ha usato quel dispositivo. Consultare solo l'elenco dei dispositivi non conta come uso di un dispositivo.

## Usarlo accanto alla console H5 {#using-it-next-to-the-h5-console}

Il client IA e la console H5 della pagina possono eseguire il debug della stessa pagina contemporaneamente. Ciò che il client registra appare anche nella console H5.

Quando apri o chiudi la console H5 su una pagina del simulatore iOS che il client usa anch'esso, il gateway riapre la connessione di debug della pagina in modo che la console parta pulita senza lasciare nulla indietro (come una pausa prima del caricamento della pagina successiva). Una chiamata a uno strumento in esecuzione in quel momento fallisce; il client può rieseguirla.

Quando il gateway si riavvia, ad esempio per aggiornarsi, `droidpier mcp` continua a girare e si riconnette quando il gateway torna, per un massimo di un minuto. Una chiamata in esecuzione in quel momento fallisce.

## Sicurezza {#security}

`droidpier mcp` raggiunge il gateway tramite un socket Unix, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Solo il tuo utente macOS può aprire la sua cartella. Il gateway non apre nessuna porta di rete per esso, e le pagine web non possono raggiungerlo.

Qualsiasi programma che gira con il tuo utente può usare il socket, come potrebbe eseguire direttamente `adb` o `simctl`. Un client con questi strumenti può leggere ciò che c'è sullo schermo, toccare e digitare qualsiasi cosa sui tuoi dispositivi, aprire qualsiasi link, avviare e chiudere app, ed eseguire qualsiasi JavaScript nelle loro pagine H5, incluse le app e le pagine in cui hai effettuato l'accesso. La pagina non chiede conferma prima che uno strumento agisca. Abilita gli strumenti nel tuo client nello stesso modo in cui abiliti altri strumenti che eseguono codice.

Vedi [Sicurezza](/it/docs/reference/security/) per il resto del gateway.

## Risoluzione dei problemi {#troubleshooting}

| Problema | Cosa fare |
|---|---|
| `droidpier mcp` termina perché il gateway non è in esecuzione | Avvia il gateway con `droidpier start`, poi riconnetti il client. |
| Il client non riesce a connettersi, o una chiamata a uno strumento fallisce, e l'errore cita MCP `2026-07-28` | Il client usa una versione precedente di MCP: aggiornalo. Se il gateway si è appena aggiornato da solo, avvia una nuova sessione nel client. |
| Gli strumenti dicono che nessun dispositivo è connesso | Apri la pagina e seleziona un dispositivo. |
| `tap` o `swipe` chiede `ui_tree` o uno screenshot | Chiama prima `ui_tree` o `screenshot` per quel dispositivo, e di nuovo dopo che è stato ruotato. |
| `tap` dice che corrispondono più elementi, o nessuno | Usa il testo esatto o l'id dei candidati che elenca, indicali entrambi, oppure tocca la posizione in `bounds`. Un elemento fuori dallo schermo non viene trovato: scorri prima fino a raggiungerlo. |
| `ui_tree` dice che lo schermo continua a muoversi | Android non può leggere uno schermo che non smette mai di muoversi. Aspetta che l'animazione finisca, oppure usa `screenshot`. |
| `open_url` dice che nessuna app apre il link | Nessuna app sul dispositivo gestisce quel link: installa l'app, oppure controlla il link. |
| Uno strumento dice che il dispositivo non è nella pagina | Aggiungi il dispositivo alla pagina, oppure ometti `device` per usare quello selezionato. |
| Uno strumento non riesce a trovare una pagina | Esegui di nuovo `list_pages`: le pagine compaiono e scompaiono man mano che le app le aprono e chiudono. |
| Uno strumento va in timeout su una pagina iOS | La pagina potrebbe essere in pausa nel debugger, ad esempio a un breakpoint nella console H5. Riprendi l'esecuzione da lì. |
