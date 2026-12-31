---
title: KI-Clients (MCP)
description: Lässt einen KI-Client wie Claude Code über den MCP-Server des Gateways die Geräte bedienen, die die Seite zeigt, und deren H5-Seiten debuggen.
sourceHash: 136152df9593
---

`droidpier mcp` verbindet einen KI-Client, der das Model Context Protocol (MCP) spricht, wie Claude Code, mit dem Gateway. Der Client kann dann die Geräte verwenden, die die Seite zeigt: die Elemente auf dem Bildschirm lesen und eines über seinen Text oder seine ID antippen, Screenshots machen, wischen, Text eingeben und Tasten drücken, Links öffnen, Apps starten und beenden, Logs und die Zwischenablage lesen und H5-Seiten debuggen (sie auflisten, JavaScript in einer ausführen, ihre Konsole lesen).

Der Client geht durch das Gateway, anstatt eine eigene Debug-Verbindung zu öffnen. Das ist bei iOS-Simulatoren wichtig: WebKit erlaubt nur einem Debugger gleichzeitig, sich an eine Seite anzuhängen, sodass ein separates Tool (wie iwdp) und die H5-Konsole der Seite sich gegenseitig verdrängen. Über das Gateway teilen sich der KI-Client und die H5-Konsole eine einzige Verbindung.

## Was Sie brauchen {#what-you-need}

- Das Gateway läuft, im Hintergrund (`droidpier start`) oder in einem Terminal-Fenster. Das Hintergrund-Gateway aktualisiert sich selbst; MCP benötigt eine am 2026-11-24 oder später veröffentlichte Version, und die Tools, die den Bildschirm bedienen, benötigen eine am 2026-12-29 oder später veröffentlichte. `ui_tree`, das Tippen über Text oder ID, `open_url`, `launch_app` und `terminate_app` kamen danach hinzu: Wenn Ihr Client `ui_tree` nicht auflistet, ist das Gateway älter. Führen Sie den Installationsbefehl erneut aus, um ein im Terminal-Fenster laufendes Gateway zu aktualisieren.
- Die Seite ist geöffnet und zeigt die Geräte, die der Client verwenden soll.
- Ein KI-Client, der die MCP-Version `2026-07-28` unterstützt. Clients, die nur ältere Versionen kennen, können sich nicht verbinden: Aktualisieren Sie den Client.

## Zu Ihrem Client hinzufügen {#add-it-to-your-client}

In Claude Code, einmalig hinzufügen:

```sh
claude mcp add droidpier -- droidpier mcp
```

Starten Sie danach eine neue Claude Code-Sitzung: Die Tools erscheinen als `mcp__droidpier__…`.

Andere Clients verwenden einen Server, der als Befehl läuft und über Standardeingabe und -ausgabe kommuniziert. Geben Sie den vollständigen Pfad der ausführbaren Datei an, da eine aus dem Dock gestartete App möglicherweise kein `~/.local/bin` in ihrem `PATH` hat:

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<Sie>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

Wenn das Gateway auf einem anderen Port läuft, fügen Sie ihn hinzu: `droidpier mcp --port 7310`.

## Die Tools {#the-tools}

| Tool | Funktion |
|---|---|
| `name_session` | Sagt in wenigen Worten, was diese KI-Sitzung gerade tut. Die Seite zeigt es über den Geräten, die die Sitzung verwendet. |
| `list_devices` | Die Geräte, die die Seite zeigt, eines pro Kachel, wenn sie nebeneinander stehen: ID, Name, Plattform (`android` oder `ios`), Art, Bildschirmgröße in Pixeln, Drehung und welches ausgewählt ist. |
| `device_status` | Dasselbe für ein einzelnes Gerät. |
| `screenshot` | Der Gerätebildschirm als PNG-Bild, mit seiner Größe in Pixeln. Wenn `device` auf `all` gesetzt ist, ein Bild für jedes Gerät, das die Seite zeigt, jeweils mit Namen, um sie zu vergleichen. |
| `ui_tree` | Die Elemente auf dem Bildschirm, ohne Screenshot aus den Informationen der Bedienungshilfen gelesen: Typ, Text, ID, Position und ob sich das Element antippen lässt oder deaktiviert ist. |
| `tap` | Tippt auf ein Element, das über seinen `text` oder seine `id` gefunden wird, oder auf eine mit `x` und `y` angegebene Position. `durationMs` über 500 ist ein langes Drücken. |
| `swipe` | Wischt von einer Position zu einer anderen, zum Beispiel um eine Liste zu scrollen. |
| `type_text` | Gibt Text in das fokussierte Feld ein. Auf iOS-Simulatoren und bei Text, den die Tastatur nicht eingeben kann, etwa Chinesisch, fügt es ihn über die Zwischenablage des Geräts ein und ersetzt, was dort stand. |
| `press_key` | Drückt eine Taste: `GoBack`, `GoHome`, `AppSwitch`, `Power`, die Lautstärketasten, `Enter`, `Backspace`, die Pfeiltasten und einige weitere. iOS-Simulatoren haben keine Lautstärketasten. |
| `rotate` | Dreht das Gerät um 90°, im Uhrzeigersinn, außer wenn `direction` `left` ist. Telefone folgen ihrem eigenen Sensor und lassen sich nicht drehen. |
| `open_url` | Öffnet einen Link auf dem Gerät: Eine Webadresse wird in einem Browser geöffnet, und ein app-eigener Link (wie `myapp://page`) führt direkt zu dieser Seite der App. |
| `launch_app`, `terminate_app` | Startet eine App oder holt sie in den Vordergrund, wenn sie bereits läuft, und beendet eine App. `app` ist auf Android der Paketname und auf iOS die Bundle-ID. Eine App zu beenden, die nicht läuft, gelingt ebenfalls. |
| `get_clipboard`, `set_clipboard` | Liest und schreibt den Text in der Zwischenablage des Geräts. |
| `read_logs` | Die neuesten Geräte-Logs (logcat auf Android, das Systemlog auf iOS-Simulatoren), gefiltert nach `app`, Mindest-`level`, `text` und `tag`; 200 Zeilen, sofern `limit` nichts anderes angibt, höchstens 1000. |
| `list_pages` | Die H5-Seiten auf diesem Gerät, jede mit einem `page`-Wert, Titel, Adresse, App und ob sie im Vordergrund ist. |
| `evaluate` | Führt einen JavaScript-Ausdruck in einer Seite aus und gibt das Ergebnis als JSON zurück. Wartet auf ein Promise. Wenn der Ausdruck einen Fehler wirft, schlägt das Tool mit dem Fehler fehl. |
| `console_logs` | Die Konsolenausgabe und nicht abgefangenen Fehler einer Seite. Die Sammlung beginnt, wenn ein Tool die Seite zum ersten Mal verwendet; auf iOS-Simulatoren enthält es auch zuvor protokollierte Meldungen. Es behält die letzten 500. Übergeben Sie den `next`-Wert der vorherigen Antwort als `since`, um nur neue Zeilen zu erhalten. |

`evaluate` und `console_logs` verwenden den `page`-Wert aus `list_pages`. Ohne ihn verwenden sie die Seite im Vordergrund; wenn mehrere Seiten im Vordergrund sind, schlagen sie fehl und listen die auswählbaren Seiten auf.

### Auf ein Element über seinen Text oder seine ID tippen {#tapping-an-element-by-its-text-or-id}

`ui_tree` listet die Elemente auf dem Bildschirm auf, die Text haben, sich antippen lassen oder eine ID tragen. Jedes Element hat:

- `type`: auf Android den letzten Teil des Klassennamens (`Button`, `TextView`), auf iOS die Rolle in den Bedienungshilfen (`Button`, `StaticText`).
- `text`: den Text, den es zeigt. Auf Android hat eine Symbolschaltfläche stattdessen `desc` (ihre Inhaltsbeschreibung). Auf iOS hat ein Feld oder ein Schalter außerdem `value`, also das, was es gerade enthält.
- `id`: auf Android die `resource-id`, auf iOS den `accessibilityIdentifier`.
- `bounds`: links, oben, rechts und unten, in denselben Pixeln wie `screenshot`.
- `clickable`, wenn es sich antippen lässt, und `disabled`, wenn es deaktiviert ist.

`tap` mit `text` oder `id` tippt auf die Mitte dieses Elements und antwortet, auf welches Element es getippt hat. Der Client braucht dafür keinen Screenshot und kann anhand derselben Liste den Wortlaut auf dem Bildschirm prüfen.

- `text` muss genau dem `text`, `desc` oder `value` des Elements entsprechen. `id` muss genau der ID entsprechen; auf Android genügt der Teil nach `:id/`. Sind beide angegeben, muss das Element zu beiden passen.
- Wenn kein Element passt, wartet `tap` bis zu 3 Sekunden darauf, dass es erscheint, da eine Seite möglicherweise noch geöffnet wird. Wenn es dann immer noch keines gibt oder wenn mehrere passen, tippt `tap` nicht. Es schlägt fehl und listet die Kandidaten mit ihren Positionen auf, sodass der Client den genauen Text angeben, die ID ergänzen oder auf eine Position tippen kann.
- Eine Schaltfläche und der Text darin, die dasselbe sagen, zählen als ein Element.

Was `ui_tree` liest:

- Auf Android wartet `uiautomator`, bis der Bildschirm zur Ruhe kommt; ein Aufruf dauert daher etwa 2 bis 4 Sekunden, und ein Bildschirm, der sich ständig bewegt (eine Animation, ein Video), lässt sich nicht lesen.
- Auf iOS-Simulatoren die App im Vordergrund und Systemhinweise, in etwa einer Viertelsekunde. Im Simulator wird nichts installiert.
- Spiele und andere Bildschirme, die alles selbst zeichnen, haben keine Elemente: Verwenden Sie dort `screenshot`. Für das, was in einer H5-Seite steckt, sieht `evaluate` mehr.

Auf iOS fragt das System, wenn ein Link zum ersten Mal eine App öffnet, ob sie geöffnet werden soll. Die Frage erscheint in `ui_tree`, und der Client kann ihre Schaltfläche **Öffnen** über den Text antippen.

### Auf eine Position tippen und wischen {#tapping-and-swiping}

`tap` mit `x` und `y` sowie `swipe` erwarten Positionen in den Pixeln des neuesten `screenshot` oder `ui_tree` des Geräts; beide verwenden dieselben Pixel, daher ruft der Client zuerst eines von beiden auf. Ein großer Bildschirm wird auf höchstens 1568 Pixel an seiner langen Seite verkleinert: Ein KI-Client verkleinert ein größeres Bild selbst, und die Positionen, die er dann angibt, würden nicht mehr zu dem Bild passen, das er erhalten hat. Die Antworten von `screenshot` und `ui_tree` nennen die Größe.

Nachdem sich das Gerät gedreht hat oder ein faltbares Gerät den Bildschirm gewechselt hat, passen die früheren Positionen nicht mehr. `tap` und `swipe` schlagen dann fehl und verlangen einen neuen `ui_tree` oder `screenshot`, statt auf die falsche Stelle zu tippen.

## Welches Gerät und welche Seiten {#which-device-and-which-pages}

Die Tools verwenden die Geräte, die die Seite zeigt. Jedes Tool außer `list_devices` nimmt ein `device` entgegen: eine ID oder einen Namen aus `list_devices`. Ohne es verwendet das Tool das ausgewählte Gerät: das eine Gerät, das die Seite zeigt, oder bei mehreren [nebeneinander](/de/docs/guides/devices/) das, auf das Sie zuletzt geklickt haben. Um ein Gerät zu verwenden, das die Seite nicht zeigt, wechseln Sie in der Seite dazu oder fügen Sie es dort hinzu. Ohne geöffnete Seite verwenden sie das Gerät, mit dem sich das Gateway zuletzt verbunden hat, und zeigen an, wenn keines vorhanden ist.

Die Seiten sind die, die das Gerät einem Debugger sehen lässt:

- Auf Android-Emulatoren und Telefonen: Chrome-Tabs und WebViews von Apps, die WebView-Debugging aktivieren.
- Auf iOS-Simulatoren: Safari-Tabs und `WKWebView`s, die `isInspectable` setzen (iOS 16.4 und neuer).

## Sehen, welche KI-Sitzung ein Gerät verwendet {#seeing-which-ai-session-uses-a-device}

Während ein KI-Client ein Gerät verwendet, zeigt die Seite die Sitzung über diesem Gerät, neben einem Robotersymbol, damit Sie erkennen, um welche Ihrer KI-Sitzungen es sich handelt:

- Was die Sitzung nach eigener Angabe gerade tut, z. B. `Einzahlungsseite prüfen`. Der Client wird angewiesen, dies mit `name_session` anzugeben, bevor er ein Gerät verwendet; ein Client, der das nicht tut, wird mit seinem Namen und dem Ordner angezeigt, in dem er läuft, z. B. `claude-code · my-app`. Ein temporärer Ordner oder Ihr Benutzerordner wird weggelassen, da sich Sitzungen daran nicht unterscheiden lassen.
- Das Letzte, was sie auf diesem Gerät getan hat, z. B. `tap "Wealth"` oder `screenshot`, und nach einer Minute, vor wie vielen Minuten, z. B. `3m`. Vergleichen Sie es mit dem Schritt, der gerade in Ihrer Sitzung läuft. Eingegebener Text, Skripte und der Teil eines Links nach `?` werden nicht angezeigt.

Den Titel, den Ihr Client für die Sitzung anzeigt, erhält das Gateway nicht, daher kann die Seite ihn nicht anzeigen.

Zwei Sitzungen auf einem Gerät werden beide aufgeführt; so bemerken Sie, wenn zwei gegeneinander arbeiten.

Die Markierung verschwindet, wenn der Client die Verbindung trennt, oder zehn Minuten nachdem er das Gerät zuletzt verwendet hat. Nur die Geräteliste anzusehen zählt nicht als Verwendung eines Geräts.

## Neben der H5-Konsole verwenden {#using-it-next-to-the-h5-console}

Der KI-Client und die H5-Konsole der Seite können dieselbe Seite gleichzeitig debuggen. Was der Client protokolliert, erscheint auch in der H5-Konsole.

Wenn Sie die H5-Konsole auf einer iOS-Simulator-Seite öffnen oder schließen, die der Client ebenfalls verwendet, öffnet das Gateway die Debug-Verbindung der Seite erneut, damit die Konsole sauber startet und nichts zurücklässt (z. B. eine Pause vor dem nächsten Seitenaufruf). Ein in diesem Moment laufender Tool-Aufruf schlägt fehl; der Client kann ihn erneut ausführen.

Wenn das Gateway neu startet, z. B. um sich zu aktualisieren, läuft `droidpier mcp` weiter und verbindet sich wieder, sobald das Gateway zurück ist, bis zu einer Minute. Ein in diesem Moment laufender Aufruf schlägt fehl.

## Sicherheit {#security}

`droidpier mcp` erreicht das Gateway über einen Unix-Socket, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Nur Ihr macOS-Benutzer kann seinen Ordner öffnen. Das Gateway öffnet dafür keinen Netzwerkport, und Webseiten können ihn nicht erreichen.

Jedes Programm, das als Ihr Benutzer läuft, kann den Socket verwenden, genau wie es selbst `adb` oder `simctl` ausführen könnte. Ein Client mit diesen Tools kann lesen, was auf dem Bildschirm steht, auf Ihren Geräten alles antippen und eingeben, jeden Link öffnen, Apps starten und beenden und beliebiges JavaScript in deren H5-Seiten ausführen, auch in Apps und auf Seiten, bei denen Sie angemeldet sind. Die Seite fragt nicht nach, bevor ein Tool handelt. Erlauben Sie die Tools in Ihrem Client so, wie Sie andere Tools erlauben, die Code ausführen.

Weitere Informationen zum Gateway finden Sie unter [Sicherheit](/de/docs/reference/security/).

## Fehlerbehebung {#troubleshooting}

| Problem | Was zu tun ist |
|---|---|
| `droidpier mcp` beendet sich, weil das Gateway nicht läuft | Starten Sie das Gateway mit `droidpier start`, und verbinden Sie den Client dann erneut. |
| Der Client kann sich nicht verbinden oder ein Tool-Aufruf schlägt fehl, und der Fehler nennt MCP `2026-07-28` | Der Client spricht eine ältere MCP-Version: Aktualisieren Sie ihn. Wenn sich das Gateway gerade selbst aktualisiert hat, starten Sie im Client eine neue Sitzung. |
| Die Tools sagen, kein Gerät ist verbunden | Öffnen Sie die Seite und wechseln Sie zu einem Gerät. |
| `tap` oder `swipe` verlangt `ui_tree` oder einen Screenshot | Rufen Sie zuerst `ui_tree` oder `screenshot` für dieses Gerät auf, und erneut, nachdem es sich gedreht hat. |
| `tap` sagt, dass mehrere Elemente passen oder keines | Verwenden Sie den genauen Text oder die ID aus den aufgelisteten Kandidaten, geben Sie beides an, oder tippen Sie auf die Position in `bounds`. Ein Element außerhalb des Bildschirms wird nicht gefunden: Wischen Sie zuerst dorthin. |
| `ui_tree` sagt, dass sich der Bildschirm ständig bewegt | Android kann einen Bildschirm nicht lesen, der nie zur Ruhe kommt. Warten Sie, bis die Animation endet, oder verwenden Sie `screenshot`. |
| `open_url` sagt, dass nichts den Link öffnet | Keine App auf dem Gerät verarbeitet diesen Link: Installieren Sie die App, oder prüfen Sie den Link. |
| Ein Tool sagt, das Gerät ist nicht auf der Seite | Fügen Sie das Gerät zur Seite hinzu, oder lassen Sie `device` weg, um das ausgewählte zu verwenden. |
| Ein Tool kann eine Seite nicht finden | Führen Sie `list_pages` erneut aus: Seiten kommen und gehen, wenn Apps sie öffnen und schließen. |
| Ein Tool überschreitet die Zeit bei einer iOS-Seite | Die Seite ist möglicherweise im Debugger pausiert, z. B. an einem Haltepunkt in der H5-Konsole. Setzen Sie sie dort fort. |
