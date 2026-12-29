---
title: AI 客戶端 (MCP)
description: 讓 AI 客戶端（例如 Claude Code）透過閘道的 MCP 伺服器，操作頁面上顯示的裝置，並對裝置上的 H5 頁面進行除錯。
sourceHash: 3acddfa239f3
---

`droidpier mcp` 將支援 Model Context Protocol (MCP) 的 AI 客戶端（例如 Claude Code）連接到閘道。客戶端即可使用頁面所顯示的裝置：讀取螢幕上的元素並依文字或 id 點按其中一個，截圖、滑動、輸入文字和按鍵，開啟連結，啟動和停止應用程式，讀取記錄和剪貼簿，並對 H5 頁面進行除錯（列出頁面、在頁面中執行 JavaScript、讀取主控台輸出）。

客戶端透過閘道連接，而不是自行建立除錯連線。這對 iOS 模擬器特別重要：WebKit 一次只允許一個偵錯器附加至頁面，因此獨立工具（例如 iwdp）和頁面的 H5 主控台會互相干擾。透過閘道，AI 客戶端和 H5 主控台共享同一個連線。

## 你需要的 {#what-you-need}

- 閘道已在執行，在背景（`droidpier start`）或終端機視窗中。背景閘道會自動更新；MCP 需要 2026-11-24 或之後發布的版本，操作螢幕的工具則需要 2026-12-29 或之後發布的版本。`ui_tree`、依文字或 id 點按、`open_url`、`launch_app` 和 `terminate_app` 是在那之後加入的：如果客戶端的工具清單中沒有 `ui_tree`，表示閘道的版本較舊。如需更新在終端機視窗中執行的閘道，請再次執行安裝命令。
- 頁面已開啟，並顯示你想讓客戶端使用的那些裝置。

## 新增到客戶端 {#add-it-to-your-client}

在 Claude Code 中，只需新增一次：

```sh
claude mcp add droidpier -- droidpier mcp
```

之後啟動一個新的 Claude Code 工作階段：工具會以 `mcp__droidpier__…` 的形式出現。

其他客戶端使用以命令方式執行、透過標準輸入輸出通訊的伺服器。請提供可執行檔的完整路徑，因為從 Dock 啟動的應用程式可能在 `PATH` 中沒有 `~/.local/bin`：

```json
{
  "mcpServers": {
    "droidpier": { "command": "/Users/<你的使用者名稱>/.local/bin/droidpier", "args": ["mcp"] }
  }
}
```

如果閘道在其他連接埠上執行，請加上：`droidpier mcp --port 7310`。

## 工具 {#the-tools}

| 工具 | 功能 |
|---|---|
| `list_devices` | 頁面顯示的裝置，並排顯示時每格一台：id、名稱、平台（`android` 或 `ios`）、類型、像素螢幕尺寸、旋轉方向，以及哪一台是選取的。 |
| `device_status` | 同樣的資訊，只針對一台裝置。 |
| `screenshot` | 裝置螢幕的 PNG 圖片，並附上像素尺寸。`device` 設為 `all` 時，頁面顯示的每台裝置各一張圖片，每張都標有裝置名稱，方便比較。 |
| `ui_tree` | 螢幕上的元素，從無障礙資訊讀取，不需要截圖：類型、文字、id、位置，以及是否可點按、是否已停用。 |
| `tap` | 點按一個依 `text` 或 `id` 找到的元素，或點按以 `x` 和 `y` 指定的位置。`durationMs` 超過 500 時為長按。 |
| `swipe` | 從一個位置滑動到另一個位置，例如捲動清單。 |
| `type_text` | 在取得焦點的欄位中輸入文字。在 iOS 模擬器上，以及遇到鍵盤無法輸入的文字（例如中文）時，會透過裝置剪貼簿貼上，並取代剪貼簿原有的內容。 |
| `press_key` | 按下一個按鍵：`GoBack`、`GoHome`、`AppSwitch`、`Power`、音量鍵、`Enter`、`Backspace`、方向鍵，以及其他幾個。iOS 模擬器沒有音量鍵。 |
| `rotate` | 將裝置旋轉 90°，預設順時針，除非 `direction` 為 `left`。手機依循自身的感應器，無法旋轉。 |
| `open_url` | 在裝置上開啟一個連結：網址以瀏覽器開啟，應用程式自己的連結（例如 `myapp://page`）則直接進入應用程式的該頁面。 |
| `launch_app`、`terminate_app` | 啟動一個應用程式（已在執行時將它切換到前景），以及停止一個應用程式。`app` 在 Android 上是套件名稱，在 iOS 上是 bundle id。停止一個未在執行的應用程式也算成功。 |
| `get_clipboard`、`set_clipboard` | 讀取和寫入裝置剪貼簿中的文字。 |
| `read_logs` | 裝置最新的記錄（Android 上為 logcat，iOS 模擬器上為系統記錄），可依 `app`、最低 `level`、`text` 和 `tag` 篩選；預設 200 行，可用 `limit` 另行指定，最多 1000 行。 |
| `list_pages` | 該裝置上的 H5 頁面，每個頁面都有 `page` 值、標題、網址、應用程式及是否在前台。 |
| `evaluate` | 在頁面中執行 JavaScript 表達式並以 JSON 格式回傳結果。會等待 Promise。表達式拋出錯誤時，工具會以該錯誤失敗。 |
| `console_logs` | 頁面的主控台輸出和未捕獲的錯誤。第一次有工具使用該頁面時開始收集；在 iOS 模擬器上也包含之前記錄的訊息。最多保留 500 筆。將上一次回應的 `next` 值作為 `since` 傳入，以取得僅有的新行。 |

`evaluate` 和 `console_logs` 需要 `list_pages` 中的 `page` 值。未傳入時使用前台頁面；有多個頁面在前台時會失敗，並列出可供選擇的頁面。

### 依文字或 id 點按元素 {#tapping-an-element-by-its-text-or-id}

`ui_tree` 會列出螢幕上帶有文字、可以點按或帶有 id 的元素。每個元素包含：

- `type`：在 Android 上是類別名稱的最後一段（`Button`、`TextView`），在 iOS 上是無障礙角色（`Button`、`StaticText`）。
- `text`：元素顯示的文字。在 Android 上，圖示按鈕沒有文字，提供的是 `desc`（它的內容描述）。在 iOS 上，輸入欄位和開關還有 `value`，也就是它目前的值。
- `id`：在 Android 上是 `resource-id`，在 iOS 上是 `accessibilityIdentifier`。
- `bounds`：左、上、右、下，像素單位與 `screenshot` 相同。
- 可以點按時有 `clickable`，已停用時有 `disabled`。

帶有 `text` 或 `id` 的 `tap` 會點按該元素的中心，並回應點到的是哪個元素。這樣點按不需要截圖，客戶端還可以用同一份清單核對螢幕上的文字。

- `text` 必須與元素的 `text`、`desc` 或 `value` 完全相同。`id` 必須與 id 完全相同；在 Android 上只寫 `:id/` 之後的部分即可。兩者都指定時，元素必須同時符合。
- 沒有元素符合時，`tap` 最多會等 3 秒讓它出現，因為頁面可能還在開啟中。仍然沒有，或有多個元素符合時，`tap` 不會點按。它會失敗並列出候選元素及其位置，客戶端可以改用確切的文字、加上 id，或點按位置。
- 按鈕和按鈕內文字相同的文字元素視為同一個元素。

`ui_tree` 能讀到的內容：

- 在 Android 上，`uiautomator` 會等到螢幕靜止，因此一次呼叫大約需要 2 到 4 秒；持續變動的螢幕（動畫、影片）無法讀取。
- 在 iOS 模擬器上，讀取前景的應用程式和系統提示，大約需要四分之一秒。不會在模擬器中安裝任何東西。
- 遊戲等所有內容都自行繪製的畫面沒有元素：這時請使用 `screenshot`。至於 H5 頁面內的內容，`evaluate` 能看到更多。

在 iOS 上，連結第一次開啟某個應用程式時，系統會詢問是否開啟。這個詢問會出現在 `ui_tree` 中，客戶端可以依文字點按其中的**打開**按鈕。

### 依位置點按和滑動 {#tapping-and-swiping}

帶有 `x` 和 `y` 的 `tap` 以及 `swipe`，位置以裝置最新一次 `screenshot` 或 `ui_tree` 的像素為單位；兩者使用相同的像素，因此客戶端要先執行其中一個。大螢幕會縮小到長邊最多 1568 像素：更大的圖片 AI 客戶端會自行縮小，它之後給出的位置就和收到的圖片對不上了。`screenshot` 和 `ui_tree` 的回應會說明尺寸。

裝置旋轉後，或摺疊裝置切換螢幕後，先前的位置就對不上了。此時 `tap` 和 `swipe` 會失敗並要求重新執行 `ui_tree` 或 `screenshot`，而不是點到錯誤的位置。

## 使用哪個裝置和頁面 {#which-device-and-which-pages}

工具使用頁面顯示的裝置。除了 `list_devices` 之外，每個工具都接受 `device`：`list_devices` 中的 id 或名稱。未傳入時，工具使用選取的裝置：頁面只顯示一台時就是那一台；[並排顯示](/zh-tw/docs/guides/devices/)多台時，則是你最後點選的那一台。要使用頁面未顯示的裝置，請在頁面中切換到它或將它加入。沒有開啟頁面時，使用閘道最後連接的裝置，沒有裝置時會提示。

頁面是裝置允許偵錯器查看的頁面：

- Android 模擬器和手機：Chrome 分頁，以及開啟 WebView 除錯的應用程式 WebView。
- iOS 模擬器：Safari 分頁，以及設定了 `isInspectable` 的 `WKWebView`（iOS 16.4 及更新版本）。

## 查看哪個 AI 工作階段正在使用裝置 {#seeing-which-ai-session-uses-a-device}

AI 客戶端使用某台裝置期間，頁面會在該裝置上方顯示這個工作階段：一個機器人圖示和一個名稱，例如 `claude-code · my-app`，也就是客戶端和它執行所在的資料夾。同一台裝置上有兩個工作階段時，兩個都會列出，你可以藉此發現它們正在互相干擾。

客戶端中斷連線後，或在它最後一次使用該裝置十分鐘後，標記就會消失。只查看裝置清單不算使用裝置。

## 與 H5 主控台一起使用 {#using-it-next-to-the-h5-console}

AI 客戶端和頁面的 H5 主控台可以同時對同一個頁面進行除錯。客戶端記錄的內容也會出現在 H5 主控台中。

在 iOS 模擬器頁面上開啟或關閉 H5 主控台（該頁面也被客戶端使用時），閘道會重新開啟頁面的除錯連線，使主控台可以全新啟動而不留任何殘留（例如下一頁載入前的暫停）。此時正在執行的工具呼叫會失敗；客戶端可以再次執行。

閘道重新啟動時（例如為了更新自己），`droidpier mcp` 會繼續執行，並在閘道恢復後（最多一分鐘內）重新連接。此時正在執行的呼叫會失敗。

## 安全性 {#security}

`droidpier mcp` 透過 Unix socket `~/Library/Application Support/Droidpier/mcp-<port>.sock` 與閘道通訊。只有你的 macOS 使用者才能開啟其資料夾。閘道不會為它開放任何網路連接埠，網頁也無法存取它。

任何以你的使用者身分執行的程式都可以使用這個 socket，就像可以自行執行 `adb` 或 `simctl` 一樣。擁有這些工具的客戶端可以讀取螢幕上的內容，在你的裝置上任意點按和輸入，開啟任意連結，啟動和停止應用程式，並在裝置的 H5 頁面中執行任意 JavaScript，包括你已登入的應用程式和頁面。工具執行動作前，頁面不會詢問。請以管理其他可執行程式碼工具的方式來管理客戶端的這些工具。

閘道的其他安全性說明請參閱[安全性](/zh-tw/docs/reference/security/)。

## 疑難排解 {#troubleshooting}

| 問題 | 解決方法 |
|---|---|
| `droidpier mcp` 因閘道未執行而退出 | 以 `droidpier start` 啟動閘道，然後重新連接客戶端。 |
| 工具顯示沒有裝置連接 | 開啟頁面並切換到裝置。 |
| `tap` 或 `swipe` 要求先執行 `ui_tree` 或截圖 | 先對該裝置執行 `ui_tree` 或 `screenshot`，裝置旋轉後再執行一次。 |
| `tap` 顯示有多個元素符合，或沒有元素符合 | 使用它列出的候選元素中的確切文字或 id，或兩者都指定，或點按 `bounds` 中的位置。不在螢幕上的元素找不到：請先滑動到該元素。 |
| `ui_tree` 顯示螢幕持續變動 | Android 無法讀取一直在變動的螢幕。請等動畫結束，或改用 `screenshot`。 |
| `open_url` 顯示沒有應用程式能開啟該連結 | 裝置上沒有應用程式處理該連結：請安裝對應的應用程式，或檢查連結。 |
| 工具顯示裝置不在頁面上 | 將裝置加入頁面，或省略 `device` 以使用選取的裝置。 |
| 工具找不到頁面 | 再次執行 `list_pages`：頁面會隨著應用程式開啟和關閉而出現和消失。 |
| 工具在 iOS 頁面上逾時 | 頁面可能在偵錯器中暫停，例如在 H5 主控台的中斷點處。請在那裡繼續執行。 |
