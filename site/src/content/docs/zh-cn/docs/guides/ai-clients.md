---
title: AI 客户端（MCP）
description: 通过网关的 MCP 服务，让 Claude Code 等 AI 客户端操作页面上显示的设备，并调试设备里的 H5 页面。
sourceHash: 8cc93ceb9ee7
---

`droidpier mcp` 把支持 Model Context Protocol（MCP）的 AI 客户端（例如 Claude Code）接到网关上。客户端随后可以使用页面上显示的设备：截图、点按、滑动、输入文字和按键，读取日志和剪贴板，调试 H5 页面（列出页面、在页面里执行 JavaScript、读取 console）。

客户端经由网关调试，不自己另开调试连接。这一点在 iOS 模拟器上很重要：WebKit 同一时间只让一个调试端连接一个页面，另起的工具（例如 iwdp）和页面里的 H5 控制台会互相顶掉。经由网关时，AI 客户端和 H5 控制台共用同一条连接。

## 需要什么 {#what-you-need}

- 网关在运行：后台运行（`droidpier start`）或在终端窗口里运行都可以。后台网关会自动更新；MCP 需要 2026-11-24 及以后发布的版本，操作屏幕的工具需要 2026-12-29 及以后发布的版本。在终端窗口里运行的网关，重新运行安装命令来更新。
- 页面开着，并且显示着你想让客户端使用的那些设备。

## 添加到客户端 {#add-it-to-your-client}

在 Claude Code 里添加一次：

```sh
claude mcp add droidpier -- droidpier mcp
```

之后新开一个 Claude Code 会话，工具会以 `mcp__droidpier__…` 的名字出现。

其他客户端接受以命令方式运行、通过标准输入输出通信的服务。请写可执行文件的完整路径，因为从程序坞启动的应用的 `PATH` 里可能没有 `~/.local/bin`：

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<you>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

如果网关不在默认端口上运行，加上端口：`droidpier mcp --port 7310`。

## 工具 {#the-tools}

| 工具 | 作用 |
|---|---|
| `list_devices` | 页面上显示的设备，并排显示时每格一台：id、名称、平台（`android` 或 `ios`）、类型、屏幕的像素尺寸、旋转方向，以及哪一台是选中的。 |
| `device_status` | 同样的信息，只针对一台设备。 |
| `screenshot` | 设备屏幕的 PNG 图片，附带像素尺寸。`device` 设为 `all` 时，页面上显示的每台设备各一张图，每张都标了设备名称，方便对比。 |
| `tap` | 点按一个位置。`durationMs` 超过 500 时是长按。 |
| `swipe` | 从一个位置滑到另一个位置，例如滚动列表。 |
| `type_text` | 往获得焦点的输入框里输入文字。在 iOS 模拟器上，以及遇到键盘打不出的文字（例如中文）时，它通过设备剪贴板粘贴，剪贴板里原有的内容会被替换。 |
| `press_key` | 按一个键：`GoBack`、`GoHome`、`AppSwitch`、`Power`、音量键、`Enter`、`Backspace`、方向键，以及另外几个。iOS 模拟器没有音量键。 |
| `rotate` | 把设备旋转 90°，默认顺时针，除非 `direction` 为 `left`。手机跟随自己的传感器，不能旋转。 |
| `get_clipboard`、`set_clipboard` | 读取和写入设备剪贴板里的文字。 |
| `read_logs` | 设备最新的日志（Android 上是 logcat，iOS 模拟器上是系统日志），可按 `app`、最低 `level`、`text` 和 `tag` 过滤；默认 200 行，可用 `limit` 另行指定，最多 1000 行。 |
| `list_pages` | 这台设备上的 H5 页面，每个都带 `page` 值、标题、地址、所属应用，以及是否在前台。 |
| `evaluate` | 在页面里执行一段 JavaScript 表达式，把结果以 JSON 返回。结果是 Promise 时会等它完成。表达式抛出异常时，工具失败并带上异常信息。 |
| `console_logs` | 页面的 console 输出和未捕获的异常。从工具第一次用到这个页面时开始收集；在 iOS 模拟器上还包括之前已经打印的内容。保留最近 500 条。把上一次返回的 `next` 作为 `since` 传入，只取新的。 |

`evaluate` 和 `console_logs` 的 `page` 参数用 `list_pages` 给出的值。不填时用前台的那个页面；前台有多个页面时，工具会失败并列出可选的页面。

### 点按和滑动 {#tapping-and-swiping}

`tap` 和 `swipe` 的位置以设备最新一张截图的像素为单位，所以客户端要先调用 `screenshot`。大屏幕的截图会缩小到长边不超过 1568 像素：更大的图片 AI 客户端会自己再缩小，它随后给出的位置就和收到的图片对不上了。`screenshot` 的返回里写明了图片的尺寸。

设备旋转后，或折叠屏切换屏幕后，之前的截图就对不上了。这时 `tap` 和 `swipe` 会失败并要求重新截图，而不是点到错误的位置。

## 用哪台设备、哪些页面 {#which-device-and-which-pages}

工具使用页面上显示的设备。除 `list_devices` 外，每个工具都接受 `device` 参数：`list_devices` 给出的 id 或名称。不填时，工具使用选中的设备：页面只显示一台时就是那一台；[并排显示](/zh-cn/docs/guides/devices/)多台时，是你最后点击的那一台。要使用页面上没有显示的设备，在页面上切换过去或把它加进来。没有页面开着时，工具使用网关最近一次连接的设备；一台都没有时会说明。

页面是设备允许调试器看到的那些：

- Android 模拟器和手机：Chrome 标签页，以及开启了 WebView 调试的应用里的 WebView。
- iOS 模拟器：Safari 标签页，以及设置了 `isInspectable` 的 `WKWebView`（iOS 16.4 及以上）。

## 查看哪个 AI 会话在使用设备 {#seeing-which-ai-session-uses-a-device}

AI 客户端使用某台设备期间，页面会在这台设备上方显示该会话：一个机器人图标和一个名称，例如 `claude-code · my-app`，即客户端和它运行所在的文件夹。同一台设备上有两个会话时，两个都会列出，你可以由此发现它们在互相干扰。

客户端断开连接后，或距它最后一次使用这台设备过去十分钟后，标记消失。只查看设备列表不算使用设备。

## 和 H5 控制台一起用 {#using-it-next-to-the-h5-console}

AI 客户端和页面里的 H5 控制台可以同时调试同一个页面。客户端打印的内容也会出现在 H5 控制台里。

在 iOS 模拟器上，客户端正在使用某个页面时，如果你打开或关闭这个页面的 H5 控制台，网关会重开这个页面的调试连接，让控制台从干净的状态开始，关闭后也不留下任何设置（例如下一个页面加载前先暂停）。这一刻正在进行的工具调用会失败，客户端重试即可。

网关重启时（例如自动更新），`droidpier mcp` 不会退出，网关回来后会自动重新连上，最多等一分钟。这一刻正在进行的调用会失败。

## 安全 {#security}

`droidpier mcp` 通过 Unix socket 连接网关：`~/Library/Application Support/Droidpier/mcp-<port>.sock`。只有你的 macOS 用户能打开它所在的文件夹。网关不为它打开任何网络端口，网页也无法访问它。

以你的用户身份运行的任何程序都可以使用这个 socket，就像它本来也能自己运行 `adb` 或 `simctl` 一样。拿到这些工具的客户端可以在你的设备上任意点按和输入，并在设备的 H5 页面里执行任意 JavaScript，包括你已经登录的应用和页面。工具执行操作前，页面不会询问。请像允许其他会执行代码的工具那样，在客户端里允许这些工具。

网关其他方面的安全说明见[安全性](/zh-cn/docs/reference/security/)。

## 故障排查 {#troubleshooting}

| 问题 | 怎么办 |
|---|---|
| 网关没有运行，`droidpier mcp` 退出 | 用 `droidpier start` 启动网关，然后让客户端重新连接。 |
| 工具说没有连接设备 | 打开页面，切换到一台设备。 |
| `tap` 或 `swipe` 要求先截图 | 先对这台设备调用 `screenshot`，设备旋转后再调用一次。 |
| 工具说设备不在页面上 | 把设备加到页面上，或者不填 `device`，使用选中的设备。 |
| 工具找不到某个页面 | 重新运行 `list_pages`：应用打开、关闭页面时，页面列表会变化。 |
| iOS 页面上工具超时 | 页面可能停在调试器里，例如停在 H5 控制台的断点上。在那里让它继续运行。 |
