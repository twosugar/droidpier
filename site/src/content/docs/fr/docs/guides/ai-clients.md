---
title: Clients IA (MCP)
description: Permet à un client IA, comme Claude Code, de piloter les périphériques affichés par la page et de déboguer leurs pages H5, via le serveur MCP de la passerelle.
sourceHash: 136152df9593
---

`droidpier mcp` connecte un client IA qui parle le Model Context Protocol (MCP), comme Claude Code, à la passerelle. Le client peut alors utiliser les périphériques affichés par la page : lire les éléments à l'écran et en toucher un par son texte ou son id, prendre des captures d'écran, balayer, saisir du texte et appuyer sur des touches, ouvrir des liens, lancer et arrêter des applications, lire les journaux et le presse-papiers, et déboguer les pages H5 (les lister, exécuter du JavaScript dans l'une d'elles, lire sa console).

Le client passe par la passerelle plutôt que d'ouvrir sa propre connexion de débogage. C'est important sur les simulateurs iOS : WebKit ne permet qu'à un seul débogueur à la fois de s'attacher à une page, si bien qu'un outil séparé (comme iwdp) et la console H5 de la page se repoussent mutuellement. Par la passerelle, le client IA et la console H5 partagent une seule connexion.

## Ce qu'il vous faut {#what-you-need}

- La passerelle en cours d'exécution, en arrière-plan (`droidpier start`) ou dans une fenêtre du Terminal. La passerelle en arrière-plan se met à jour toute seule ; MCP nécessite une version publiée le 2026-11-24 ou plus tard, et les outils qui pilotent l'écran une version publiée le 2026-12-29 ou plus tard. `ui_tree`, le toucher par texte ou par id, `open_url`, `launch_app` et `terminate_app` sont arrivés ensuite : si votre client ne liste pas `ui_tree`, la passerelle est plus ancienne. Exécutez à nouveau la commande d'installation pour mettre à jour une passerelle qui tourne dans une fenêtre du Terminal.
- La page ouverte, affichant les périphériques que vous souhaitez que le client utilise.
- Un client IA qui prend en charge la version `2026-07-28` de MCP. Les clients qui ne connaissent que des versions antérieures ne peuvent pas se connecter : mettez le client à jour.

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
| `name_session` | Indique en quelques mots ce que fait cette session IA. La page l'affiche au-dessus des périphériques que la session utilise. |
| `list_devices` | Les périphériques affichés par la page, un par tuile lorsqu'ils sont côte à côte : id, nom, plateforme (`android` ou `ios`), type, taille d'écran en pixels, rotation, et lequel est sélectionné. |
| `device_status` | La même chose pour un seul périphérique. |
| `screenshot` | L'écran du périphérique sous forme d'image PNG, avec sa taille en pixels. Avec `device` à `all`, une image pour chaque périphérique affiché par la page, chacune portant son nom, pour les comparer. |
| `ui_tree` | Les éléments à l'écran, lus dans les informations d'accessibilité sans capture d'écran : type, texte, id, position, et s'il peut être touché ou s'il est désactivé. |
| `tap` | Touche un élément trouvé par son `text` ou son `id`, ou une position donnée par `x` et `y`. Un `durationMs` supérieur à 500 est un appui long. |
| `swipe` | Balaye d'une position à une autre, par exemple pour faire défiler une liste. |
| `type_text` | Saisit du texte dans le champ qui a le focus. Sur les simulateurs iOS, et pour le texte que le clavier ne peut pas saisir, comme le chinois, il le colle via le presse-papiers du périphérique et remplace ce qui s'y trouvait. |
| `press_key` | Appuie sur une touche : `GoBack`, `GoHome`, `AppSwitch`, `Power`, les touches de volume, `Enter`, `Backspace`, les touches fléchées et quelques autres. Les simulateurs iOS n'ont pas de touches de volume. |
| `rotate` | Tourne le périphérique de 90°, dans le sens horaire sauf si `direction` vaut `left`. Les téléphones suivent leur propre capteur et ne peuvent pas être tournés. |
| `open_url` | Ouvre un lien sur le périphérique : une adresse web s'ouvre dans un navigateur, et un lien propre à une application (comme `myapp://page`) mène directement à cette page de l'application. |
| `launch_app`, `terminate_app` | Lance une application, ou la ramène au premier plan si elle tourne déjà, et arrête une application. `app` est le nom du paquet sur Android et le bundle id sur iOS. Arrêter une application qui ne tourne pas réussit aussi. |
| `get_clipboard`, `set_clipboard` | Lit et écrit le texte du presse-papiers du périphérique. |
| `read_logs` | Les derniers journaux du périphérique (logcat sur Android, le journal système sur les simulateurs iOS), filtrés par `app`, `level` minimal, `text` et `tag` ; 200 lignes sauf si `limit` en décide autrement, 1000 au maximum. |
| `list_pages` | Les pages H5 sur ce périphérique, chacune avec une valeur `page`, un titre, une adresse, une application et si elle est au premier plan. |
| `evaluate` | Exécute une expression JavaScript dans une page et renvoie le résultat en JSON. Attend une promesse. Si l'expression lève une erreur, l'outil échoue avec cette erreur. |
| `console_logs` | La sortie console et les erreurs non capturées d'une page. La collecte commence la première fois qu'un outil utilise cette page ; sur les simulateurs iOS, elle inclut aussi les messages enregistrés auparavant. Elle conserve les 500 derniers. Passez la valeur `next` de la réponse précédente comme `since` pour n'obtenir que les nouvelles lignes. |

`evaluate` et `console_logs` utilisent la valeur `page` de `list_pages`. Sans elle, ils utilisent la page au premier plan ; si plusieurs pages sont au premier plan, ils échouent et listent les pages parmi lesquelles choisir.

### Toucher un élément par son texte ou son id {#tapping-an-element-by-its-text-or-id}

`ui_tree` liste les éléments à l'écran qui ont du texte, peuvent être touchés ou portent un id. Chaque élément a :

- `type` : la dernière partie du nom de la classe sur Android (`Button`, `TextView`), le rôle d'accessibilité sur iOS (`Button`, `StaticText`).
- `text` : le texte qu'il affiche. Sur Android, un bouton à icône a `desc` (sa description de contenu) à la place. Sur iOS, un champ ou un interrupteur a aussi `value`, ce qu'il contient à cet instant.
- `id` : le `resource-id` sur Android, l'`accessibilityIdentifier` sur iOS.
- `bounds` : gauche, haut, droite et bas, dans les mêmes pixels que `screenshot`.
- `clickable` lorsqu'il peut être touché, et `disabled` lorsqu'il est désactivé.

`tap` avec `text` ou `id` touche le centre de cet élément et répond en indiquant quel élément il a touché. Le client n'a pas besoin de capture d'écran pour cela, et peut vérifier le libellé affiché à l'écran dans la même liste.

- `text` doit être exactement égal au `text`, au `desc` ou au `value` de l'élément. `id` doit être exactement égal à l'id ; sur Android, la partie après `:id/` suffit. Avec les deux, l'élément doit correspondre aux deux.
- Lorsqu'aucun élément ne correspond, `tap` attend jusqu'à 3 secondes qu'il apparaisse, car une page peut être encore en train de s'ouvrir. S'il n'y en a toujours aucun, ou si plusieurs correspondent, `tap` ne touche rien. Il échoue et liste les candidats avec leurs positions, pour que le client puisse donner le texte exact, ajouter l'id ou toucher une position.
- Un bouton et le texte qu'il contient, s'ils disent la même chose, comptent pour un seul élément.

Ce que lit `ui_tree` :

- Sur Android, `uiautomator` attend que l'écran cesse de bouger ; un appel prend donc environ 2 à 4 secondes, et un écran qui bouge sans arrêt (une animation, une vidéo) ne peut pas être lu.
- Sur les simulateurs iOS, l'application au premier plan et les alertes système, en un quart de seconde environ. Rien n'est installé dans le simulateur.
- Les jeux et les autres écrans qui dessinent tout eux-mêmes n'ont pas d'éléments : utilisez-y `screenshot`. Pour le contenu d'une page H5, `evaluate` en voit davantage.

Sur iOS, la première fois qu'un lien ouvre une application, le système demande s'il faut l'ouvrir. La question apparaît dans `ui_tree`, et le client peut toucher son bouton **Ouvrir** par son texte.

### Toucher et balayer une position {#tapping-and-swiping}

`tap` avec `x` et `y`, ainsi que `swipe`, prennent des positions dans les pixels du dernier `screenshot` ou `ui_tree` du périphérique ; les deux utilisent les mêmes pixels, le client appelle donc d'abord l'un des deux. Un grand écran est réduit à 1568 pixels au maximum sur son grand côté : un client IA réduit lui-même une image plus grande, et les positions qu'il donne ensuite ne correspondraient plus à l'image qu'il a reçue. Les réponses de `screenshot` et de `ui_tree` indiquent la taille.

Après une rotation du périphérique, ou lorsqu'un appareil pliable change d'écran, les positions précédentes ne correspondent plus. `tap` et `swipe` échouent alors et demandent un nouveau `ui_tree` ou `screenshot` au lieu de toucher au mauvais endroit.

## Quel périphérique et quelles pages {#which-device-and-which-pages}

Les outils utilisent les périphériques affichés par la page. Tous les outils sauf `list_devices` acceptent un `device` : un id ou un nom issu de `list_devices`. Sans lui, l'outil utilise le périphérique sélectionné : le seul périphérique affiché par la page ou, s'il y en a plusieurs [côte à côte](/fr/docs/guides/devices/), celui sur lequel vous avez cliqué en dernier. Pour utiliser un périphérique que la page n'affiche pas, basculez vers lui ou ajoutez-le dans la page. Sans page ouverte, ils utilisent le dernier périphérique auquel la passerelle s'est connectée, et l'indiquent s'il n'y en a aucun.

Les pages sont celles que le périphérique autorise un débogueur à voir :

- Sur les émulateurs et téléphones Android : onglets Chrome, et WebViews des applications activant le débogage WebView.
- Sur les simulateurs iOS : onglets Safari, et `WKWebView`s qui définissent `isInspectable` (iOS 16.4 et ultérieur).

## Voir quelle session IA utilise un périphérique {#seeing-which-ai-session-uses-a-device}

Tant qu'un client IA utilise un périphérique, la page affiche la session au-dessus de ce périphérique, à côté d'une icône de robot, pour que vous sachiez de laquelle de vos sessions IA il s'agit :

- Ce que la session déclare faire, par exemple `Vérifier la page de dépôt`. Le client reçoit pour consigne de l'indiquer avec `name_session` avant d'utiliser un périphérique ; un client qui ne le fait pas est affiché par son nom et le dossier dans lequel il s'exécute, par exemple `claude-code · my-app`. Un dossier temporaire ou votre dossier personnel est omis, car il ne permet pas de distinguer les sessions.
- La dernière chose qu'elle a faite sur ce périphérique, par exemple `tap "Wealth"` ou `screenshot`, et, au bout d'une minute, depuis combien de minutes, par exemple `3m`. Comparez-la avec l'étape en cours dans votre session. Le texte saisi, les scripts et la partie d'un lien située après `?` ne sont pas affichés.

Le titre que votre client affiche pour la session ne parvient pas à la passerelle ; la page ne peut donc pas l'afficher.

Deux sessions sur un même périphérique sont toutes deux listées, ce qui vous permet de remarquer que deux d'entre elles se gênent.

La marque disparaît lorsque le client se déconnecte, ou dix minutes après sa dernière utilisation de ce périphérique. Consulter seulement la liste des périphériques ne compte pas comme une utilisation.

## Utilisation à côté de la console H5 {#using-it-next-to-the-h5-console}

Le client IA et la console H5 de la page peuvent déboguer la même page en même temps. Ce que le client enregistre apparaît aussi dans la console H5.

Lorsque vous ouvrez ou fermez la console H5 sur une page de simulateur iOS que le client utilise également, la passerelle rouvre la connexion de débogage de la page pour que la console commence proprement et ne laisse rien derrière elle (comme une pause avant le chargement de la page suivante). Un appel d'outil en cours à ce moment-là échoue ; le client peut le réexécuter.

Lorsque la passerelle redémarre, par exemple pour se mettre à jour, `droidpier mcp` continue de tourner et se reconnecte dès que la passerelle est de retour, pendant jusqu'à une minute. Un appel en cours à ce moment-là échoue.

## Sécurité {#security}

`droidpier mcp` atteint la passerelle via un socket Unix, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Seul votre utilisateur macOS peut ouvrir son dossier. La passerelle n'ouvre aucun port réseau pour cela, et les pages web ne peuvent pas l'atteindre.

Tout programme s'exécutant sous votre utilisateur peut utiliser le socket, comme il pourrait exécuter `adb` ou `simctl` directement. Un client avec ces outils peut lire ce qui est à l'écran, toucher et saisir n'importe quoi sur vos périphériques, ouvrir n'importe quel lien, lancer et arrêter des applications, et exécuter n'importe quel JavaScript dans leurs pages H5, y compris dans des applications et des pages où vous êtes connecté. La page ne demande rien avant qu'un outil agisse. Autorisez les outils dans votre client de la même façon que vous autorisez d'autres outils qui exécutent du code.

Voir [Sécurité](/fr/docs/reference/security/) pour le reste de la passerelle.

## Résolution de problèmes {#troubleshooting}

| Problème | Que faire |
|---|---|
| `droidpier mcp` quitte car la passerelle n'est pas en cours d'exécution | Démarrez la passerelle avec `droidpier start`, puis reconnectez le client. |
| Le client ne peut pas se connecter, ou un appel d'outil échoue, et l'erreur mentionne MCP `2026-07-28` | Le client utilise une version plus ancienne de MCP : mettez-le à jour. Si la passerelle vient de se mettre à jour, démarrez une nouvelle session dans le client. |
| Les outils indiquent qu'aucun périphérique n'est connecté | Ouvrez la page et basculez vers un périphérique. |
| `tap` ou `swipe` demande `ui_tree` ou une capture d'écran | Appelez d'abord `ui_tree` ou `screenshot` pour ce périphérique, puis à nouveau après sa rotation. |
| `tap` indique que plusieurs éléments correspondent, ou aucun | Utilisez le texte exact ou l'id des candidats qu'il liste, donnez les deux, ou touchez la position donnée par `bounds`. Un élément hors de l'écran n'est pas trouvé : balayez d'abord jusqu'à lui. |
| `ui_tree` indique que l'écran bouge sans arrêt | Android ne peut pas lire un écran qui ne cesse jamais de bouger. Attendez la fin de l'animation, ou utilisez `screenshot`. |
| `open_url` indique que rien n'ouvre le lien | Aucune application du périphérique ne gère ce lien : installez l'application, ou vérifiez le lien. |
| Un outil indique que le périphérique n'est pas sur la page | Ajoutez le périphérique à la page, ou omettez `device` pour utiliser celui qui est sélectionné. |
| Un outil ne trouve pas de page | Exécutez à nouveau `list_pages` : les pages apparaissent et disparaissent à mesure que les applications les ouvrent et les ferment. |
| Un outil dépasse le délai d'attente sur une page iOS | La page est peut-être en pause dans le débogueur, par exemple à un point d'arrêt dans la console H5. Reprenez l'exécution depuis là. |
