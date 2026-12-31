---
title: Clientes de IA (MCP)
description: Permite a un cliente de IA, como Claude Code, manejar los dispositivos que muestra la página y depurar sus páginas H5, a través del servidor MCP del gateway.
sourceHash: 136152df9593
---

`droidpier mcp` conecta un cliente de IA que habla el Model Context Protocol (MCP), como Claude Code, al gateway. El cliente puede entonces usar los dispositivos que muestra la página: leer los elementos de la pantalla y tocar uno por su texto o su id, tomar capturas de pantalla, deslizar, escribir y pulsar teclas, abrir enlaces, iniciar y detener apps, leer los registros y el portapapeles, y depurar páginas H5 (listarlas, ejecutar JavaScript en una de ellas, leer su consola).

El cliente pasa por el gateway en lugar de abrir su propia conexión de depuración. Esto importa en los simuladores de iOS: WebKit solo permite que un depurador a la vez se adjunte a una página, por lo que una herramienta separada (como iwdp) y la consola H5 de la página se desplazan mutuamente. A través del gateway, el cliente de IA y la consola H5 comparten una sola conexión.

## Lo que necesitas {#what-you-need}

- El gateway en ejecución, en segundo plano (`droidpier start`) o en una ventana de Terminal. El gateway en segundo plano se actualiza solo; MCP necesita una versión publicada el 2026-11-24 o posterior, y las herramientas que manejan la pantalla necesitan una publicada el 2026-12-29 o posterior. `ui_tree`, tocar por texto o id, `open_url`, `launch_app` y `terminate_app` llegaron después: si tu cliente no lista `ui_tree`, el gateway es más antiguo. Ejecuta el comando de instalación de nuevo para actualizar un gateway que se ejecuta en una ventana de Terminal.
- La página abierta, mostrando los dispositivos que quieres que use el cliente.
- Un cliente de IA compatible con la versión `2026-07-28` de MCP. Los clientes que solo conocen versiones anteriores no pueden conectarse: actualiza el cliente.

## Añádelo a tu cliente {#add-it-to-your-client}

En Claude Code, añádelo una sola vez:

```sh
claude mcp add droidpier -- droidpier mcp
```

Inicia una nueva sesión de Claude Code después: las herramientas aparecen como `mcp__droidpier__…`.

Otros clientes usan un servidor que se ejecuta como un comando y se comunica por entrada y salida estándar. Indica la ruta completa del ejecutable, ya que una app iniciada desde el Dock puede no tener `~/.local/bin` en su `PATH`:

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<tú>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

Si el gateway se ejecuta en otro puerto, añádelo: `droidpier mcp --port 7310`.

## Las herramientas {#the-tools}

| Herramienta | Qué hace |
|---|---|
| `name_session` | Dice en pocas palabras qué está haciendo esta sesión de IA. La página lo muestra encima de los dispositivos que usa la sesión. |
| `list_devices` | Los dispositivos que muestra la página, uno por recuadro cuando están uno al lado del otro: id, nombre, plataforma (`android` o `ios`), tipo, tamaño de pantalla en píxeles, rotación y cuál está seleccionado. |
| `device_status` | Lo mismo para un solo dispositivo. |
| `screenshot` | La pantalla del dispositivo como imagen PNG, con su tamaño en píxeles. Con `device` en `all`, una imagen por cada dispositivo que muestra la página, cada una con su nombre, para compararlas. |
| `ui_tree` | Los elementos de la pantalla, leídos de la información de accesibilidad sin captura de pantalla: tipo, texto, id, posición y si se puede tocar o está deshabilitado. |
| `tap` | Toca un elemento encontrado por su `text` o su `id`, o una posición indicada con `x` e `y`. Un `durationMs` superior a 500 es una pulsación larga. |
| `swipe` | Desliza de una posición a otra, por ejemplo para desplazar una lista. |
| `type_text` | Escribe texto en el campo que tiene el foco. En simuladores de iOS, y para texto que el teclado no puede escribir, como el chino, lo pega a través del portapapeles del dispositivo y reemplaza lo que había en él. |
| `press_key` | Pulsa una tecla: `GoBack`, `GoHome`, `AppSwitch`, `Power`, las teclas de volumen, `Enter`, `Backspace`, las teclas de flecha y algunas más. Los simuladores de iOS no tienen teclas de volumen. |
| `rotate` | Gira el dispositivo 90°, en sentido horario salvo que `direction` sea `left`. Los teléfonos siguen su propio sensor y no se pueden girar. |
| `open_url` | Abre un enlace en el dispositivo: una dirección web se abre en un navegador, y un enlace propio de una app (como `myapp://page`) lleva directamente a esa página de la app. |
| `launch_app`, `terminate_app` | Inicia una app, o la trae al frente si ya está en ejecución, y detiene una app. `app` es el nombre del paquete en Android y el bundle id en iOS. Detener una app que no está en ejecución también funciona. |
| `get_clipboard`, `set_clipboard` | Lee y escribe el texto del portapapeles del dispositivo. |
| `read_logs` | Los registros más recientes del dispositivo (logcat en Android, el registro del sistema en simuladores de iOS), filtrados por `app`, `level` mínimo, `text` y `tag`; 200 líneas salvo que `limit` indique otra cosa, 1000 como máximo. |
| `list_pages` | Las páginas H5 en ese dispositivo, cada una con un valor `page`, título, dirección, app y si está en primer plano. |
| `evaluate` | Ejecuta una expresión JavaScript en una página y devuelve el resultado como JSON. Espera una promesa. Si la expresión lanza un error, la herramienta falla con ese error. |
| `console_logs` | La salida de consola y los errores no capturados de una página. La recopilación comienza la primera vez que una herramienta usa esa página; en simuladores de iOS también incluye los mensajes registrados antes. Conserva los últimos 500. Pasa el valor `next` de la respuesta anterior como `since` para obtener solo las líneas nuevas. |

`evaluate` y `console_logs` usan el valor `page` de `list_pages`. Sin él, usan la página en primer plano; cuando hay varias páginas en primer plano, fallan y listan las páginas para elegir.

### Tocar un elemento por su texto o su id {#tapping-an-element-by-its-text-or-id}

`ui_tree` lista los elementos de la pantalla que tienen texto, se pueden tocar o llevan un id. Cada elemento tiene:

- `type`: la última parte del nombre de la clase en Android (`Button`, `TextView`), el rol de accesibilidad en iOS (`Button`, `StaticText`).
- `text`: el texto que muestra. En Android, un botón de icono tiene en su lugar `desc` (su descripción de contenido). En iOS, un campo o un interruptor tiene además `value`, lo que contiene en ese momento.
- `id`: el `resource-id` en Android, el `accessibilityIdentifier` en iOS.
- `bounds`: izquierda, arriba, derecha y abajo, en los mismos píxeles que `screenshot`.
- `clickable` cuando se puede tocar, y `disabled` cuando está deshabilitado.

`tap` con `text` o `id` toca el centro de ese elemento y responde qué elemento ha tocado. El cliente no necesita ninguna captura de pantalla para esto, y puede comprobar el texto de la pantalla en esa misma lista.

- `text` debe ser exactamente igual al `text`, `desc` o `value` del elemento. `id` debe ser exactamente igual al id; en Android basta con la parte que sigue a `:id/`. Con los dos, el elemento debe coincidir con ambos.
- Cuando ningún elemento coincide, `tap` espera hasta 3 segundos a que aparezca, porque puede que una página aún se esté abriendo. Cuando sigue sin haber ninguno, o cuando coinciden varios, `tap` no toca. Falla y lista los candidatos con sus posiciones, para que el cliente pueda dar el texto exacto, añadir el id o tocar una posición.
- Un botón y el texto que contiene, si dicen lo mismo, cuentan como un solo elemento.

Lo que lee `ui_tree`:

- En Android, `uiautomator` espera a que la pantalla deje de moverse, así que una llamada tarda entre 2 y 4 segundos, y una pantalla que no deja de moverse (una animación, un vídeo) no se puede leer.
- En simuladores de iOS, la app en primer plano y las alertas del sistema, en aproximadamente un cuarto de segundo. No se instala nada en el simulador.
- Los juegos y otras pantallas que lo dibujan todo por su cuenta no tienen elementos: usa `screenshot` en ellos. Para lo que hay dentro de una página H5, `evaluate` ve más.

En iOS, la primera vez que un enlace abre una app, el sistema pregunta si quieres abrirla. La pregunta aparece en `ui_tree`, y el cliente puede tocar su botón **Abrir** por el texto.

### Tocar y deslizar una posición {#tapping-and-swiping}

`tap` con `x` e `y`, y `swipe`, reciben posiciones en los píxeles del `screenshot` o `ui_tree` más reciente del dispositivo; ambos usan los mismos píxeles, así que el cliente llama primero a uno de ellos. Una pantalla grande se reduce a 1568 píxeles como máximo en su lado largo: un cliente de IA reduce por su cuenta una imagen más grande, y las posiciones que da después ya no coincidirían con la imagen que se le envió. Las respuestas de `screenshot` y `ui_tree` indican el tamaño.

Después de que el dispositivo gira, o de que un plegable cambia de pantalla, las posiciones anteriores ya no coinciden. Entonces `tap` y `swipe` fallan y piden un `ui_tree` o un `screenshot` nuevo en lugar de tocar en el lugar equivocado.

## Qué dispositivo y qué páginas {#which-device-and-which-pages}

Las herramientas usan los dispositivos que muestra la página. Todas las herramientas salvo `list_devices` aceptan un `device`: un id o un nombre de `list_devices`. Sin él, la herramienta usa el dispositivo seleccionado: el único dispositivo que muestra la página o, con varios [uno al lado del otro](/es/docs/guides/devices/), el último en el que hiciste clic. Para usar un dispositivo que la página no muestra, cambia a él o añádelo en la página. Sin ninguna página abierta, usan el último dispositivo al que se conectó el gateway, e indican cuando no hay ninguno.

Las páginas son las que el dispositivo permite que un depurador vea:

- En emuladores y teléfonos Android: pestañas de Chrome y WebViews de apps que activan la depuración de WebView.
- En simuladores de iOS: pestañas de Safari y `WKWebView`s que establecen `isInspectable` (iOS 16.4 y posterior).

## Ver qué sesión de IA usa un dispositivo {#seeing-which-ai-session-uses-a-device}

Mientras un cliente de IA usa un dispositivo, la página muestra la sesión encima de ese dispositivo, junto a un icono de robot, para que sepas cuál de tus sesiones de IA es:

- Lo que la sesión dice que está haciendo, como `Revisar la página de depósitos`. Al cliente se le indica que lo diga con `name_session` antes de usar un dispositivo; un cliente que no lo hace se muestra con su nombre y la carpeta en la que se ejecuta, como `claude-code · my-app`. Una carpeta temporal o tu carpeta personal se omiten, porque no sirven para distinguir las sesiones.
- Lo último que hizo en ese dispositivo, como `tap "Wealth"` o `screenshot`, y, pasado un minuto, cuántos minutos hace, como `3m`. Compáralo con el paso que se está ejecutando en tu sesión. El texto escrito, los scripts y la parte de un enlace que va después de `?` no se muestran.

El título que tu cliente muestra para la sesión no llega al gateway, así que la página no puede mostrarlo.

Si hay dos sesiones en un mismo dispositivo, aparecen las dos, y así notas que dos de ellas se están estorbando.

La marca desaparece cuando el cliente se desconecta, o diez minutos después de la última vez que usó ese dispositivo. Consultar solo la lista de dispositivos no cuenta como usar un dispositivo.

## Usarlo junto a la consola H5 {#using-it-next-to-the-h5-console}

El cliente de IA y la consola H5 de la página pueden depurar la misma página a la vez. Lo que registra el cliente también aparece en la consola H5.

Cuando abres o cierras la consola H5 en una página del simulador de iOS que el cliente también usa, el gateway reabre la conexión de depuración de la página para que la consola empiece limpia sin dejar nada atrás (como una pausa antes de que cargue la siguiente página). Una llamada de herramienta en ese momento falla; el cliente puede ejecutarla de nuevo.

Cuando el gateway se reinicia, por ejemplo para actualizarse, `droidpier mcp` sigue ejecutándose y se vuelve a conectar cuando el gateway regresa, durante hasta un minuto. Una llamada en ese momento falla.

## Seguridad {#security}

`droidpier mcp` llega al gateway a través de un socket Unix, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Solo tu usuario de macOS puede abrir su carpeta. El gateway no abre ningún puerto de red para él, y las páginas web no pueden alcanzarlo.

Cualquier programa que se ejecute como tu usuario puede usar el socket, igual que podría ejecutar `adb` o `simctl` directamente. Un cliente con estas herramientas puede leer lo que hay en la pantalla, tocar y escribir cualquier cosa en tus dispositivos, abrir cualquier enlace, iniciar y detener apps, y ejecutar cualquier JavaScript en sus páginas H5, incluidas las apps y páginas en las que has iniciado sesión. La página no pregunta antes de que una herramienta actúe. Permite las herramientas en tu cliente de la misma manera que permites otras herramientas que ejecutan código.

Consulta [Seguridad](/es/docs/reference/security/) para el resto del gateway.

## Solución de problemas {#troubleshooting}

| Problema | Qué hacer |
|---|---|
| `droidpier mcp` termina porque el gateway no está en ejecución | Inicia el gateway con `droidpier start` y luego vuelve a conectar el cliente. |
| El cliente no puede conectarse, o falla una llamada a una herramienta, y el error menciona MCP `2026-07-28` | El cliente usa una versión anterior de MCP: actualízalo. Si el gateway acaba de actualizarse solo, inicia una nueva sesión en el cliente. |
| Las herramientas dicen que no hay ningún dispositivo conectado | Abre la página y cambia a un dispositivo. |
| `tap` o `swipe` pide `ui_tree` o una captura de pantalla | Llama primero a `ui_tree` o `screenshot` para ese dispositivo, y otra vez después de que gire. |
| `tap` dice que coinciden varios elementos, o ninguno | Usa el texto exacto o el id de los candidatos que lista, da los dos, o toca la posición de `bounds`. Un elemento que está fuera de la pantalla no se encuentra: desliza primero hasta él. |
| `ui_tree` dice que la pantalla no deja de moverse | Android no puede leer una pantalla que nunca deja de moverse. Espera a que termine la animación, o usa `screenshot`. |
| `open_url` dice que nada abre el enlace | Ninguna app del dispositivo gestiona ese enlace: instala la app, o revisa el enlace. |
| Una herramienta dice que el dispositivo no está en la página | Añade el dispositivo a la página, u omite `device` para usar el seleccionado. |
| Una herramienta no puede encontrar una página | Ejecuta `list_pages` de nuevo: las páginas aparecen y desaparecen a medida que las apps las abren y cierran. |
| Una herramienta agota el tiempo de espera en una página de iOS | La página puede estar pausada en el depurador, por ejemplo en un punto de interrupción en la consola H5. Reanúdala desde ahí. |
