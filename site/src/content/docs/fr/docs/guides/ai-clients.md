---
title: Clients IA (MCP)
description: Permet à un client IA, comme Claude Code, de piloter les périphériques affichés par la page et de déboguer leurs pages H5, via le serveur MCP de la passerelle.
sourceHash: 8cc93ceb9ee7
---

`droidpier mcp` connecte un client IA qui parle le Model Context Protocol (MCP), comme Claude Code, à la passerelle. Le client peut alors utiliser les périphériques affichés par la page : prendre des captures d'écran, toucher, balayer, saisir du texte et appuyer sur des touches, lire les journaux et le presse-papiers, et déboguer les pages H5 (les lister, exécuter du JavaScript dans l'une d'elles, lire sa console).

Le client passe par la passerelle plutôt que d'ouvrir sa propre connexion de débogage. C'est important sur les simulateurs iOS : WebKit ne permet qu'à un seul débogueur à la fois de s'attacher à une page, si bien qu'un outil séparé (comme iwdp) et la console H5 de la page se repoussent mutuellement. Par la passerelle, le client IA et la console H5 partagent une seule connexion.

## Ce qu'il vous faut {#what-you-need}

- La passerelle en cours d'exécution, en arrière-plan (`droidpier start`) ou dans une fenêtre du Terminal. La passerelle en arrière-plan se met à jour toute seule ; MCP nécessite une version publiée le 2026-11-24 ou plus tard, et les outils qui pilotent l'écran une version publiée le 2026-12-29 ou plus tard. Exécutez à nouveau la commande d'installation pour mettre à jour une passerelle qui tourne dans une fenêtre du Terminal.
- La page ouverte, affichant les périphériques que vous souhaitez que le client utilise.

## Ajout dans votre client {#add-it-to-your-client}

Dans Claude Code, ajoutez-le une seule fois :

```sh
claude mcp add droidpier -- droidpier mcp
```

Démarrez ensuite une nouvelle session Claude Code : les outils apparaissent sous la forme `mcp__droidpier__…`.

Les autres clients utilisent un serveur qui s'exécute comme une commande et communique via l'entrée et la sortie standard. Fournissez le chemin complet de l'exécutable, car une application lancée depuis le Dock peut ne pas avoir `~/.local/bin` dans son `PATH` :

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<vous>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

Si la passerelle tourne sur un autre port, ajoutez-le : `droidpier mcp --port 7310`.

## Les outils {#the-tools}

| Outil | Ce qu'il fait |
|---|---|
| `list_devices` | Les périphériques affichés par la page, un par tuile lorsqu'ils sont côte à côte : id, nom, plateforme (`android` ou `ios`), type, taille d'écran en pixels, rotation, et lequel est sélectionné. |
| `device_status` | La même chose pour un seul périphérique. |
| `screenshot` | L'écran du périphérique sous forme d'image PNG, avec sa taille en pixels. Avec `device` à `all`, une image pour chaque périphérique affiché par la page, chacune portant son nom, pour les comparer. |
| `tap` | Touche une position. Un `durationMs` supérieur à 500 est un appui long. |
| `swipe` | Balaye d'une position à une autre, par exemple pour faire défiler une liste. |
| `type_text` | Saisit du texte dans le champ qui a le focus. Sur les simulateurs iOS, et pour le texte que le clavier ne peut pas saisir, comme le chinois, il le colle via le presse-papiers du périphérique et remplace ce qui s'y trouvait. |
| `press_key` | Appuie sur une touche : `GoBack`, `GoHome`, `AppSwitch`, `Power`, les touches de volume, `Enter`, `Backspace`, les touches fléchées et quelques autres. Les simulateurs iOS n'ont pas de touches de volume. |
| `rotate` | Tourne le périphérique de 90°, dans le sens horaire sauf si `direction` vaut `left`. Les téléphones suivent leur propre capteur et ne peuvent pas être tournés. |
| `get_clipboard`, `set_clipboard` | Lit et écrit le texte du presse-papiers du périphérique. |
| `read_logs` | Les derniers journaux du périphérique (logcat sur Android, le journal système sur les simulateurs iOS), filtrés par `app`, `level` minimal, `text` et `tag` ; 200 lignes sauf si `limit` en décide autrement, 1000 au maximum. |
| `list_pages` | Les pages H5 sur ce périphérique, chacune avec une valeur `page`, un titre, une adresse, une application et si elle est au premier plan. |
| `evaluate` | Exécute une expression JavaScript dans une page et renvoie le résultat en JSON. Attend une promesse. Si l'expression lève une erreur, l'outil échoue avec cette erreur. |
| `console_logs` | La sortie console et les erreurs non capturées d'une page. La collecte commence la première fois qu'un outil utilise cette page ; sur les simulateurs iOS, elle inclut aussi les messages enregistrés auparavant. Elle conserve les 500 derniers. Passez la valeur `next` de la réponse précédente comme `since` pour n'obtenir que les nouvelles lignes. |

`evaluate` et `console_logs` utilisent la valeur `page` de `list_pages`. Sans elle, ils utilisent la page au premier plan ; si plusieurs pages sont au premier plan, ils échouent et listent les pages parmi lesquelles choisir.

### Toucher et balayer {#tapping-and-swiping}

`tap` et `swipe` prennent des positions en pixels de la dernière capture d'écran du périphérique ; le client prend donc d'abord un `screenshot`. Un grand écran est réduit à 1568 pixels au maximum sur son grand côté : un client IA réduit lui-même une image plus grande, et les positions qu'il donne ensuite ne correspondraient plus à l'image qu'il a reçue. La réponse de `screenshot` indique la taille de l'image.

Après une rotation du périphérique, ou lorsqu'un appareil pliable change d'écran, la capture précédente ne correspond plus. `tap` et `swipe` échouent alors et demandent une nouvelle capture au lieu de toucher au mauvais endroit.

## Quel périphérique et quelles pages {#which-device-and-which-pages}

Les outils utilisent les périphériques affichés par la page. Tous les outils sauf `list_devices` acceptent un `device` : un id ou un nom issu de `list_devices`. Sans lui, l'outil utilise le périphérique sélectionné : le seul périphérique affiché par la page ou, s'il y en a plusieurs [côte à côte](/fr/docs/guides/devices/), celui sur lequel vous avez cliqué en dernier. Pour utiliser un périphérique que la page n'affiche pas, basculez vers lui ou ajoutez-le dans la page. Sans page ouverte, ils utilisent le dernier périphérique auquel la passerelle s'est connectée, et l'indiquent s'il n'y en a aucun.

Les pages sont celles que le périphérique autorise un débogueur à voir :

- Sur les émulateurs et téléphones Android : onglets Chrome, et WebViews des applications activant le débogage WebView.
- Sur les simulateurs iOS : onglets Safari, et `WKWebView`s qui définissent `isInspectable` (iOS 16.4 et ultérieur).

## Voir quelle session IA utilise un périphérique {#seeing-which-ai-session-uses-a-device}

Tant qu'un client IA utilise un périphérique, la page affiche la session au-dessus de ce périphérique : une icône de robot et un nom tel que `claude-code · my-app`, le client et le dossier dans lequel il s'exécute. Deux sessions sur un même périphérique sont toutes deux listées, ce qui vous permet de remarquer que deux d'entre elles se gênent.

La marque disparaît lorsque le client se déconnecte, ou dix minutes après sa dernière utilisation de ce périphérique. Consulter seulement la liste des périphériques ne compte pas comme une utilisation.

## Utilisation à côté de la console H5 {#using-it-next-to-the-h5-console}

Le client IA et la console H5 de la page peuvent déboguer la même page en même temps. Ce que le client enregistre apparaît aussi dans la console H5.

Lorsque vous ouvrez ou fermez la console H5 sur une page de simulateur iOS que le client utilise également, la passerelle rouvre la connexion de débogage de la page pour que la console commence proprement et ne laisse rien derrière elle (comme une pause avant le chargement de la page suivante). Un appel d'outil en cours à ce moment-là échoue ; le client peut le réexécuter.

Lorsque la passerelle redémarre, par exemple pour se mettre à jour, `droidpier mcp` continue de tourner et se reconnecte dès que la passerelle est de retour, pendant jusqu'à une minute. Un appel en cours à ce moment-là échoue.

## Sécurité {#security}

`droidpier mcp` atteint la passerelle via un socket Unix, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Seul votre utilisateur macOS peut ouvrir son dossier. La passerelle n'ouvre aucun port réseau pour cela, et les pages web ne peuvent pas l'atteindre.

Tout programme s'exécutant sous votre utilisateur peut utiliser le socket, comme il pourrait exécuter `adb` ou `simctl` directement. Un client avec ces outils peut toucher et saisir n'importe quoi sur vos périphériques et exécuter n'importe quel JavaScript dans leurs pages H5, y compris dans des applications et des pages où vous êtes connecté. La page ne demande rien avant qu'un outil agisse. Autorisez les outils dans votre client de la même façon que vous autorisez d'autres outils qui exécutent du code.

Voir [Sécurité](/fr/docs/reference/security/) pour le reste de la passerelle.

## Résolution de problèmes {#troubleshooting}

| Problème | Que faire |
|---|---|
| `droidpier mcp` quitte car la passerelle n'est pas en cours d'exécution | Démarrez la passerelle avec `droidpier start`, puis reconnectez le client. |
| Les outils indiquent qu'aucun périphérique n'est connecté | Ouvrez la page et basculez vers un périphérique. |
| `tap` ou `swipe` demande une capture d'écran | Prenez d'abord un `screenshot` de ce périphérique, puis un autre après sa rotation. |
| Un outil indique que le périphérique n'est pas sur la page | Ajoutez le périphérique à la page, ou omettez `device` pour utiliser celui qui est sélectionné. |
| Un outil ne trouve pas de page | Exécutez à nouveau `list_pages` : les pages apparaissent et disparaissent à mesure que les applications les ouvrent et les ferment. |
| Un outil dépasse le délai d'attente sur une page iOS | La page est peut-être en pause dans le débogueur, par exemple à un point d'arrêt dans la console H5. Reprenez l'exécution depuis là. |
