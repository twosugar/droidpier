---
title: AI clients (MCP)
description: Let an AI client such as Claude Code operate the devices the page shows and debug their H5 pages, through the gateway's MCP server.
---

`droidpier mcp` connects an AI client that speaks the Model Context Protocol (MCP), such as Claude Code, to the gateway. The client can then use the devices the page shows: read the elements on the screen and tap one by its text or id, take screenshots, swipe, type and press keys, open links, start and stop apps, read logs and the clipboard, and debug H5 pages (list them, run JavaScript in one, read its console).

The client goes through the gateway instead of opening its own debugging connection. This matters on iOS simulators: WebKit lets only one debugger at a time attach to a page, so a separate tool (such as iwdp) and the page's H5 console push each other off. Through the gateway, the AI client and the H5 console share one connection.

## What you need

- The gateway running, in the background (`droidpier start`) or in a Terminal window. The background gateway updates itself; MCP needs a version published on 2026-11-24 or later, and the tools that operate the screen need one published on 2026-12-29 or later. `ui_tree`, tapping by text or id, `open_url`, `launch_app` and `terminate_app` came after that: if your client does not list `ui_tree`, the gateway is older. Run the install command again to update a gateway that runs in a Terminal window.
- The page open, showing the devices you want the client to use.
- An AI client that supports the MCP version `2026-07-28`. Clients that only know earlier versions cannot connect: update the client.

## Add it to your client

In Claude Code, add it once:

```sh
claude mcp add droidpier -- droidpier mcp
```

Start a new Claude Code session afterwards: the tools appear as `mcp__droidpier__…`.

Other clients take a server that runs as a command and talks over standard input and output. Give the full path of the executable, since an app started from the Dock may not have `~/.local/bin` in its `PATH`:

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<you>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

If the gateway runs on another port, add it: `droidpier mcp --port 7310`.

## The tools

| Tool | What it does |
|---|---|
| `name_session` | Says in a few words what this AI session is doing. The page shows it above the devices the session uses. |
| `list_devices` | The devices the page shows, one per tile when they are side by side: id, name, platform (`android` or `ios`), kind, screen size in pixels, rotation, and which one is selected. |
| `device_status` | The same for one device. |
| `screenshot` | The device screen as a PNG image, with its size in pixels. With `device` set to `all`, one image for each device the page shows, each named, to compare them. |
| `ui_tree` | The elements on the screen, read from the accessibility information without a screenshot: type, text, id, position, and whether it can be tapped or is disabled. |
| `tap` | Taps an element found by its `text` or `id`, or a position given as `x` and `y`. `durationMs` above 500 is a long press. |
| `swipe` | Swipes from one position to another, for example to scroll a list. |
| `type_text` | Types text into the focused field. On iOS simulators, and for text the keyboard cannot type such as Chinese, it pastes through the device clipboard and replaces what was there. |
| `press_key` | Presses a key: `GoBack`, `GoHome`, `AppSwitch`, `Power`, the volume keys, `Enter`, `Backspace`, the arrow keys and a few more. iOS simulators have no volume keys. |
| `rotate` | Turns the device 90°, clockwise unless `direction` is `left`. Phones follow their own sensor and cannot be turned. |
| `open_url` | Opens a link on the device: a browser opens a web address, and an app's own link (such as `myapp://page`) goes straight to that page of the app. |
| `launch_app`, `terminate_app` | Starts an app, or brings it to the front when it already runs, and stops an app. `app` is the package name on Android and the bundle id on iOS. Stopping an app that does not run succeeds too. |
| `get_clipboard`, `set_clipboard` | Reads and writes the text on the device clipboard. |
| `read_logs` | The latest device logs (logcat on Android, the system log on iOS simulators), filtered by `app`, minimum `level`, `text` and `tag`; 200 lines unless `limit` says otherwise, 1000 at most. |
| `list_pages` | The H5 pages on the device, each with a `page` value, title, address, app and whether it is in the foreground. |
| `evaluate` | Runs a JavaScript expression in a page and returns the result as JSON. It waits for a promise. When the expression throws, the tool fails with the error. |
| `console_logs` | The console output and uncaught errors of a page. Collecting starts the first time a tool uses that page; on iOS simulators it also includes the messages logged before. It keeps the last 500. Pass the `next` value of the previous answer as `since` to get only new lines. |

`evaluate` and `console_logs` take the `page` value from `list_pages`. Without it they use the page in the foreground; when several pages are in the foreground, they fail and list the pages to choose from.

### Tapping an element by its text or id

`ui_tree` lists the elements on the screen that have text, can be tapped, or carry an id. Each element has:

- `type`: the last part of the class name on Android (`Button`, `TextView`), the accessibility role on iOS (`Button`, `StaticText`).
- `text`: the text it shows. On Android an icon button has `desc` (its content description) instead. On iOS a field or a switch also has `value`, what it currently holds.
- `id`: the `resource-id` on Android, the `accessibilityIdentifier` on iOS.
- `bounds`: left, top, right and bottom, in the same pixels as `screenshot`.
- `clickable` when it can be tapped, and `disabled` when it is turned off.

`tap` with `text` or `id` taps the middle of that element, and answers which element it tapped. The client needs no screenshot for this, and can check the wording on the screen from the same list.

- `text` must equal the element's `text`, `desc` or `value` exactly. `id` must equal the id exactly; on Android the part after `:id/` is enough. With both, the element must match both.
- When no element matches, `tap` waits up to 3 seconds for it to appear, since a page may still be opening. When there is still none, or when several match, `tap` does not tap. It fails and lists the candidates with their positions, so the client can give the exact text, add the id, or tap a position.
- A button and the text inside it that say the same count as one element.

What `ui_tree` reads:

- On Android, `uiautomator` waits until the screen stops moving, so a call takes about 2 to 4 seconds, and a screen that keeps moving (an animation, a video) cannot be read.
- On iOS simulators, the app in the foreground and system alerts, in about a quarter of a second. Nothing is installed in the simulator.
- Games and other screens that draw everything themselves have no elements: use `screenshot` there. For what is inside an H5 page, `evaluate` sees more.

On iOS, the first time a link opens an app, the system asks whether to open it. The question shows up in `ui_tree`, and the client can tap its **Open** button by text.

### Tapping and swiping a position

`tap` with `x` and `y`, and `swipe`, take positions in the pixels of the device's latest `screenshot` or `ui_tree`; both use the same pixels, so the client calls one of them first. A large screen is scaled down to at most 1568 pixels on its long side: an AI client scales a larger image down itself, and the positions it then gives would no longer match the image it was sent. The answers of `screenshot` and `ui_tree` say the size.

After the device turns, or a foldable changes screens, the earlier positions no longer match. `tap` and `swipe` then fail and ask for a new `ui_tree` or `screenshot` instead of tapping the wrong place.

## Which device and which pages

The tools use the devices the page shows. Every tool except `list_devices` takes a `device`: an id or name from `list_devices`. Without it, the tool uses the selected device: the one device the page shows, or with several [side by side](/docs/guides/devices/), the one you clicked last. To use a device the page does not show, switch to it or add it in the page. With no page open, the tools use the device the gateway connected to last, and say so when there is none.

The pages are the ones the device lets a debugger see:

- On Android emulators and phones: Chrome tabs, and WebViews of apps that turn on WebView debugging.
- On iOS simulators: Safari tabs, and `WKWebView`s that set `isInspectable` (iOS 16.4 and later).

## Seeing which AI session uses a device

While an AI client uses a device, the page shows the session above that device, next to a robot icon, so that you can tell which of your AI sessions it is:

- What the session says it is doing, such as `Check the deposit page`. The client is told to say so with `name_session` before it uses a device; a client that does not is shown by its name and the folder it runs in, such as `claude-code · my-app`. A temporary folder or your home folder is left out, since it does not tell sessions apart.
- The last thing it did on that device, such as `tap "Wealth"` or `screenshot`, and after a minute how many minutes ago, such as `3m`. Compare it with the step running in your session. Typed text, scripts and the part of a link after `?` are not shown.

The title your client shows for the session does not reach the gateway, so the page cannot show it.

Two sessions on one device are both listed, which is how you notice two of them working against each other.

The mark goes when the client disconnects, or ten minutes after it last used that device. Looking at the device list alone does not count as using a device.

## Using it next to the H5 console

The AI client and the page's H5 console can debug the same page at once. What the client logs shows up in the H5 console too.

When you open or close the H5 console on an iOS simulator page that the client also uses, the gateway reopens the page's debugging connection so that the console starts clean and leaves nothing behind (such as a pause before the next page loads). A tool call running at that moment fails; the client can run it again.

When the gateway restarts, for example to update itself, `droidpier mcp` keeps running and connects again when the gateway is back, for up to a minute. A call running at that moment fails.

## Security

`droidpier mcp` reaches the gateway through a Unix socket, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Only your macOS user can open its folder. The gateway opens no network port for it, and web pages cannot reach it.

Any program that runs as your user can use the socket, like it could run `adb` or `simctl` itself. A client with these tools can read what is on the screen, tap and type anything on your devices, open any link, start and stop apps, and run any JavaScript in their H5 pages, including apps and pages where you are signed in. The page does not ask before a tool acts. Allow the tools in your client the way you allow other tools that run code.

See [Security](/docs/reference/security/) for the rest of the gateway.

## Troubleshooting

| Problem | What to do |
|---|---|
| `droidpier mcp` exits because the gateway is not running | Start the gateway with `droidpier start`, then reconnect the client. |
| The client cannot connect, or a tool call fails, and the error names MCP `2026-07-28` | The client speaks an older MCP version: update it. If the gateway has just updated itself, start a new session in the client. |
| The tools say no device is connected | Open the page and switch to a device. |
| `tap` or `swipe` asks for `ui_tree` or a screenshot | Call `ui_tree` or `screenshot` for that device first, and again after it turns. |
| `tap` says several elements match, or none | Use the exact text or the id from the candidates it lists, give both, or tap the position in `bounds`. An element that is off the screen is not found: swipe to it first. |
| `ui_tree` says the screen keeps moving | Android cannot read a screen that never stops moving. Wait for the animation to end, or use `screenshot`. |
| `open_url` says nothing opens the link | No app on the device handles that link: install the app, or check the link. |
| A tool says the device is not on the page | Add the device to the page, or leave `device` out to use the selected one. |
| A tool cannot find a page | Run `list_pages` again: pages come and go as apps open and close them. |
| A tool times out on an iOS page | The page may be paused in the debugger, for example at a breakpoint in the H5 console. Resume it there. |
