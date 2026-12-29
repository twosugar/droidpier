---
title: KI-Clients (MCP)
description: Lässt einen KI-Client wie Claude Code über den MCP-Server des Gateways die Geräte bedienen, die die Seite zeigt, und deren H5-Seiten debuggen.
sourceHash: 8cc93ceb9ee7
---

`droidpier mcp` verbindet einen KI-Client, der das Model Context Protocol (MCP) spricht, wie Claude Code, mit dem Gateway. Der Client kann dann die Geräte verwenden, die die Seite zeigt: Screenshots machen, tippen, wischen, Text eingeben und Tasten drücken, Logs und die Zwischenablage lesen und H5-Seiten debuggen (sie auflisten, JavaScript in einer ausführen, ihre Konsole lesen).

Der Client geht durch das Gateway, anstatt eine eigene Debug-Verbindung zu öffnen. Das ist bei iOS-Simulatoren wichtig: WebKit erlaubt nur einem Debugger gleichzeitig, sich an eine Seite anzuhängen, sodass ein separates Tool (wie iwdp) und die H5-Konsole der Seite sich gegenseitig verdrängen. Über das Gateway teilen sich der KI-Client und die H5-Konsole eine einzige Verbindung.

## Was Sie brauchen {#what-you-need}

- Das Gateway läuft, im Hintergrund (`droidpier start`) oder in einem Terminal-Fenster. Das Hintergrund-Gateway aktualisiert sich selbst; MCP benötigt eine am 2026-11-24 oder später veröffentlichte Version, und die Tools, die den Bildschirm bedienen, benötigen eine am 2026-12-29 oder später veröffentlichte. Führen Sie den Installationsbefehl erneut aus, um ein im Terminal-Fenster laufendes Gateway zu aktualisieren.
- Die Seite ist geöffnet und zeigt die Geräte, die der Client verwenden soll.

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
| `list_devices` | Die Geräte, die die Seite zeigt, eines pro Kachel, wenn sie nebeneinander stehen: ID, Name, Plattform (`android` oder `ios`), Art, Bildschirmgröße in Pixeln, Drehung und welches ausgewählt ist. |
| `device_status` | Dasselbe für ein einzelnes Gerät. |
| `screenshot` | Der Gerätebildschirm als PNG-Bild, mit seiner Größe in Pixeln. Wenn `device` auf `all` gesetzt ist, ein Bild für jedes Gerät, das die Seite zeigt, jeweils mit Namen, um sie zu vergleichen. |
| `tap` | Tippt auf eine Position. `durationMs` über 500 ist ein langes Drücken. |
| `swipe` | Wischt von einer Position zu einer anderen, zum Beispiel um eine Liste zu scrollen. |
| `type_text` | Gibt Text in das fokussierte Feld ein. Auf iOS-Simulatoren und bei Text, den die Tastatur nicht eingeben kann, etwa Chinesisch, fügt es ihn über die Zwischenablage des Geräts ein und ersetzt, was dort stand. |
| `press_key` | Drückt eine Taste: `GoBack`, `GoHome`, `AppSwitch`, `Power`, die Lautstärketasten, `Enter`, `Backspace`, die Pfeiltasten und einige weitere. iOS-Simulatoren haben keine Lautstärketasten. |
| `rotate` | Dreht das Gerät um 90°, im Uhrzeigersinn, außer wenn `direction` `left` ist. Telefone folgen ihrem eigenen Sensor und lassen sich nicht drehen. |
| `get_clipboard`, `set_clipboard` | Liest und schreibt den Text in der Zwischenablage des Geräts. |
| `read_logs` | Die neuesten Geräte-Logs (logcat auf Android, das Systemlog auf iOS-Simulatoren), gefiltert nach `app`, Mindest-`level`, `text` und `tag`; 200 Zeilen, sofern `limit` nichts anderes angibt, höchstens 1000. |
| `list_pages` | Die H5-Seiten auf diesem Gerät, jede mit einem `page`-Wert, Titel, Adresse, App und ob sie im Vordergrund ist. |
| `evaluate` | Führt einen JavaScript-Ausdruck in einer Seite aus und gibt das Ergebnis als JSON zurück. Wartet auf ein Promise. Wenn der Ausdruck einen Fehler wirft, schlägt das Tool mit dem Fehler fehl. |
| `console_logs` | Die Konsolenausgabe und nicht abgefangenen Fehler einer Seite. Die Sammlung beginnt, wenn ein Tool die Seite zum ersten Mal verwendet; auf iOS-Simulatoren enthält es auch zuvor protokollierte Meldungen. Es behält die letzten 500. Übergeben Sie den `next`-Wert der vorherigen Antwort als `since`, um nur neue Zeilen zu erhalten. |

`evaluate` und `console_logs` verwenden den `page`-Wert aus `list_pages`. Ohne ihn verwenden sie die Seite im Vordergrund; wenn mehrere Seiten im Vordergrund sind, schlagen sie fehl und listen die auswählbaren Seiten auf.

### Tippen und Wischen {#tapping-and-swiping}

`tap` und `swipe` erwarten Positionen in Pixeln des neuesten Screenshots des Geräts, daher macht der Client zuerst einen `screenshot`. Ein großer Bildschirm wird auf höchstens 1568 Pixel an seiner langen Seite verkleinert: Ein KI-Client verkleinert ein größeres Bild selbst, und die Positionen, die er dann angibt, würden nicht mehr zu dem Bild passen, das er erhalten hat. Die Antwort von `screenshot` nennt die Größe des Bildes.

Nachdem sich das Gerät gedreht hat oder ein faltbares Gerät den Bildschirm gewechselt hat, passt der frühere Screenshot nicht mehr. `tap` und `swipe` schlagen dann fehl und verlangen einen neuen Screenshot, statt auf die falsche Stelle zu tippen.

## Welches Gerät und welche Seiten {#which-device-and-which-pages}

Die Tools verwenden die Geräte, die die Seite zeigt. Jedes Tool außer `list_devices` nimmt ein `device` entgegen: eine ID oder einen Namen aus `list_devices`. Ohne es verwendet das Tool das ausgewählte Gerät: das eine Gerät, das die Seite zeigt, oder bei mehreren [nebeneinander](/de/docs/guides/devices/) das, auf das Sie zuletzt geklickt haben. Um ein Gerät zu verwenden, das die Seite nicht zeigt, wechseln Sie in der Seite dazu oder fügen Sie es dort hinzu. Ohne geöffnete Seite verwenden sie das Gerät, mit dem sich das Gateway zuletzt verbunden hat, und zeigen an, wenn keines vorhanden ist.

Die Seiten sind die, die das Gerät einem Debugger sehen lässt:

- Auf Android-Emulatoren und Telefonen: Chrome-Tabs und WebViews von Apps, die WebView-Debugging aktivieren.
- Auf iOS-Simulatoren: Safari-Tabs und `WKWebView`s, die `isInspectable` setzen (iOS 16.4 und neuer).

## Sehen, welche KI-Sitzung ein Gerät verwendet {#seeing-which-ai-session-uses-a-device}

Während ein KI-Client ein Gerät verwendet, zeigt die Seite die Sitzung über diesem Gerät: ein Robotersymbol und einen Namen wie `claude-code · my-app`, den Client und den Ordner, in dem er läuft. Zwei Sitzungen auf einem Gerät werden beide aufgeführt; so bemerken Sie, wenn zwei gegeneinander arbeiten.

Die Markierung verschwindet, wenn der Client die Verbindung trennt, oder zehn Minuten nachdem er das Gerät zuletzt verwendet hat. Nur die Geräteliste anzusehen zählt nicht als Verwendung eines Geräts.

## Neben der H5-Konsole verwenden {#using-it-next-to-the-h5-console}

Der KI-Client und die H5-Konsole der Seite können dieselbe Seite gleichzeitig debuggen. Was der Client protokolliert, erscheint auch in der H5-Konsole.

Wenn Sie die H5-Konsole auf einer iOS-Simulator-Seite öffnen oder schließen, die der Client ebenfalls verwendet, öffnet das Gateway die Debug-Verbindung der Seite erneut, damit die Konsole sauber startet und nichts zurücklässt (z. B. eine Pause vor dem nächsten Seitenaufruf). Ein in diesem Moment laufender Tool-Aufruf schlägt fehl; der Client kann ihn erneut ausführen.

Wenn das Gateway neu startet, z. B. um sich zu aktualisieren, läuft `droidpier mcp` weiter und verbindet sich wieder, sobald das Gateway zurück ist, bis zu einer Minute. Ein in diesem Moment laufender Aufruf schlägt fehl.

## Sicherheit {#security}

`droidpier mcp` erreicht das Gateway über einen Unix-Socket, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Nur Ihr macOS-Benutzer kann seinen Ordner öffnen. Das Gateway öffnet dafür keinen Netzwerkport, und Webseiten können ihn nicht erreichen.

Jedes Programm, das als Ihr Benutzer läuft, kann den Socket verwenden, genau wie es selbst `adb` oder `simctl` ausführen könnte. Ein Client mit diesen Tools kann auf Ihren Geräten alles antippen und eingeben und beliebiges JavaScript in deren H5-Seiten ausführen, auch in Apps und auf Seiten, bei denen Sie angemeldet sind. Die Seite fragt nicht nach, bevor ein Tool handelt. Erlauben Sie die Tools in Ihrem Client so, wie Sie andere Tools erlauben, die Code ausführen.

Weitere Informationen zum Gateway finden Sie unter [Sicherheit](/de/docs/reference/security/).

## Fehlerbehebung {#troubleshooting}

| Problem | Was zu tun ist |
|---|---|
| `droidpier mcp` beendet sich, weil das Gateway nicht läuft | Starten Sie das Gateway mit `droidpier start`, und verbinden Sie den Client dann erneut. |
| Die Tools sagen, kein Gerät ist verbunden | Öffnen Sie die Seite und wechseln Sie zu einem Gerät. |
| `tap` oder `swipe` verlangt einen Screenshot | Machen Sie zuerst einen `screenshot` dieses Geräts, und erneut, nachdem es sich gedreht hat. |
| Ein Tool sagt, das Gerät ist nicht auf der Seite | Fügen Sie das Gerät zur Seite hinzu, oder lassen Sie `device` weg, um das ausgewählte zu verwenden. |
| Ein Tool kann eine Seite nicht finden | Führen Sie `list_pages` erneut aus: Seiten kommen und gehen, wenn Apps sie öffnen und schließen. |
| Ein Tool überschreitet die Zeit bei einer iOS-Seite | Die Seite ist möglicherweise im Debugger pausiert, z. B. an einem Haltepunkt in der H5-Konsole. Setzen Sie sie dort fort. |
