---
title: AI clients (MCP)
description: Let an AI client such as Claude Code operate the devices the page shows and debug their H5 pages, through the gateway's MCP server.
---

`droidpier mcp` connects an AI client that speaks the Model Context Protocol (MCP), such as Claude Code, to the gateway. The client can then use the devices the page shows: take screenshots, tap, swipe, type and press keys, read logs and the clipboard, and debug H5 pages (list them, run JavaScript in one, read its console).

The client goes through the gateway instead of opening its own debugging connection. This matters on iOS simulators: WebKit lets only one debugger at a time attach to a page, so a separate tool (such as iwdp) and the page's H5 console push each other off. Through the gateway, the AI client and the H5 console share one connection.

## What you need

- The gateway running, in the background (`droidpier start`) or in a Terminal window. The background gateway updates itself; MCP needs a version published on 2026-11-24 or later, and the tools that operate the screen need one published on 2026-12-29 or later. Run the install command again to update a gateway that runs in a Terminal window.
- The page open, showing the devices you want the client to use.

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
| `list_devices` | The devices the page shows, one per tile when they are side by side: id, name, platform (`android` or `ios`), kind, screen size in pixels, rotation, and which one is selected. |
| `device_status` | The same for one device. |
| `screenshot` | The device screen as a PNG image, with its size in pixels. With `device` set to `all`, one image for each device the page shows, each named, to compare them. |
| `tap` | Taps a position. `durationMs` above 500 is a long press. |
| `swipe` | Swipes from one position to another, for example to scroll a list. |
| `type_text` | Types text into the focused field. On iOS simulators, and for text the keyboard cannot type such as Chinese, it pastes through the device clipboard and replaces what was there. |
| `press_key` | Presses a key: `GoBack`, `GoHome`, `AppSwitch`, `Power`, the volume keys, `Enter`, `Backspace`, the arrow keys and a few more. iOS simulators have no volume keys. |
| `rotate` | Turns the device 90°, clockwise unless `direction` is `left`. Phones follow their own sensor and cannot be turned. |
| `get_clipboard`, `set_clipboard` | Reads and writes the text on the device clipboard. |
| `read_logs` | The latest device logs (logcat on Android, the system log on iOS simulators), filtered by `app`, minimum `level`, `text` and `tag`; 200 lines unless `limit` says otherwise, 1000 at most. |
| `list_pages` | The H5 pages on the device, each with a `page` value, title, address, app and whether it is in the foreground. |
| `evaluate` | Runs a JavaScript expression in a page and returns the result as JSON. It waits for a promise. When the expression throws, the tool fails with the error. |
| `console_logs` | The console output and uncaught errors of a page. Collecting starts the first time a tool uses that page; on iOS simulators it also includes the messages logged before. It keeps the last 500. Pass the `next` value of the previous answer as `since` to get only new lines. |

`evaluate` and `console_logs` take the `page` value from `list_pages`. Without it they use the page in the foreground; when several pages are in the foreground, they fail and list the pages to choose from.

### Tapping and swiping

`tap` and `swipe` take positions in pixels of the device's latest screenshot, so the client takes a `screenshot` first. A large screen is scaled down to at most 1568 pixels on its long side: an AI client scales a larger image down itself, and the positions it then gives would no longer match the image it was sent. The answer of `screenshot` says the size of the image.

After the device turns, or a foldable changes screens, the earlier screenshot no longer matches. `tap` and `swipe` then fail and ask for a new screenshot instead of tapping the wrong place.

## Which device and which pages

The tools use the devices the page shows. Every tool except `list_devices` takes a `device`: an id or name from `list_devices`. Without it, the tool uses the selected device: the one device the page shows, or with several [side by side](/docs/guides/devices/), the one you clicked last. To use a device the page does not show, switch to it or add it in the page. With no page open, the tools use the device the gateway connected to last, and say so when there is none.

The pages are the ones the device lets a debugger see:

- On Android emulators and phones: Chrome tabs, and WebViews of apps that turn on WebView debugging.
- On iOS simulators: Safari tabs, and `WKWebView`s that set `isInspectable` (iOS 16.4 and later).

## Seeing which AI session uses a device

While an AI client uses a device, the page shows the session above that device: a robot icon and a name such as `claude-code · my-app`, the client and the folder it runs in. Two sessions on one device are both listed, which is how you notice two of them working against each other.

The mark goes when the client disconnects, or ten minutes after it last used that device. Looking at the device list alone does not count as using a device.

## Using it next to the H5 console

The AI client and the page's H5 console can debug the same page at once. What the client logs shows up in the H5 console too.

When you open or close the H5 console on an iOS simulator page that the client also uses, the gateway reopens the page's debugging connection so that the console starts clean and leaves nothing behind (such as a pause before the next page loads). A tool call running at that moment fails; the client can run it again.

When the gateway restarts, for example to update itself, `droidpier mcp` keeps running and connects again when the gateway is back, for up to a minute. A call running at that moment fails.

## Security

`droidpier mcp` reaches the gateway through a Unix socket, `~/Library/Application Support/Droidpier/mcp-<port>.sock`. Only your macOS user can open its folder. The gateway opens no network port for it, and web pages cannot reach it.

Any program that runs as your user can use the socket, like it could run `adb` or `simctl` itself. A client with these tools can tap and type anything on your devices and run any JavaScript in their H5 pages, including apps and pages where you are signed in. The page does not ask before a tool acts. Allow the tools in your client the way you allow other tools that run code.

See [Security](/docs/reference/security/) for the rest of the gateway.

## Troubleshooting

| Problem | What to do |
|---|---|
| `droidpier mcp` exits because the gateway is not running | Start the gateway with `droidpier start`, then reconnect the client. |
| The tools say no device is connected | Open the page and switch to a device. |
| `tap` or `swipe` asks for a screenshot | Take a `screenshot` of that device first, and again after it turns. |
| A tool says the device is not on the page | Add the device to the page, or leave `device` out to use the selected one. |
| A tool cannot find a page | Run `list_pages` again: pages come and go as apps open and close them. |
| A tool times out on an iOS page | The page may be paused in the debugger, for example at a breakpoint in the H5 console. Resume it there. |
