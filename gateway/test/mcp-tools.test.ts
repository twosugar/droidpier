import { test } from "node:test";
import assert from "node:assert/strict";
import { createMcpTools, describeCall, type McpDeps, type McpDevice } from "../src/mcp-tools.ts";
import type { McpClient } from "../src/mcp.ts";
import type { CdpClient } from "../src/cdp.ts";
import type { LogFilter } from "../../shared/logcat.ts";
import type { WebViewPage } from "../../shared/protocol.ts";
import type { UiNode, UiTree } from "../../shared/ui-tree.ts";

const PAGE: WebViewPage = { socket: "webview_devtools_remote_1", id: "p1", title: "Demo", url: "https://example.com/", visible: true, pkg: "com.example" };
const BG: WebViewPage = { ...PAGE, id: "p2", title: "", url: "about:blank", visible: false };

/** 假的调试连接：handle 决定每条命令的回话，emit 推事件。 */
function fakeCdp(handle: (method: string, params: any) => any) {
  const listeners = new Map<string, Array<(p: any) => void>>();
  let closedResolve!: () => void;
  const f = {
    calls: [] as Array<{ method: string; params: any }>,
    closes: 0,
    emit: (event: string, p: any) => listeners.get(event)?.forEach((cb) => cb(p)),
    end: () => closedResolve(),
    cdp: {
      send: async (method: string, params?: any) => {
        f.calls.push({ method, params });
        return handle(method, params);
      },
      on: (event: string, cb: (p: any) => void) => {
        listeners.set(event, [...(listeners.get(event) ?? []), cb]);
        return () => {};
      },
      close: () => void f.closes++,
      closed: new Promise<void>((r) => (closedResolve = r)),
    } as CdpClient,
  };
  return f;
}

/** 只有文件头的 PNG：工具只读里面的宽高。 */
function png(width: number, height: number, tag = 0) {
  const b = Buffer.alloc(25);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  b[24] = tag;
  return b;
}
const ME: McpClient = { client: "claude-code", dir: "/work/app" };

function setup(webkit: boolean, handle: (method: string, params: any) => any = () => ({}), findWaitMs = 0) {
  const f = fakeCdp(handle);
  let connects = 0;
  const a: McpDevice = { id: "emulator-5554", name: "Pixel 8", platform: webkit ? "ios" : "android", kind: "emulator", width: 1080, height: 2400, rotation: 0, selected: true };
  const b: McpDevice = { id: "SIM-B", name: "iPhone 16", platform: "ios", kind: "phone", width: 1206, height: 2622, rotation: 0, selected: false };
  const state = {
    /** 页面上的设备；默认只有 a。 */
    devices: [a],
    a,
    b,
    touches: [] as string[],
    keys: [] as string[],
    texts: [] as string[],
    clips: new Map<string, string>(),
    resized: [] as string[],
    used: [] as string[],
    named: [] as string[],
    logAsks: [] as Array<{ dev: string; f: LogFilter; limit: number }>,
    touchError: null as Error | null,
    /** 每台设备的界面元素；没给的设备读不出来。 */
    trees: new Map<string, UiTree>(),
    opened: [] as string[],
    shotError: new Map<string, Error>(),
  };
  const deps: McpDeps = {
    devices: async () => state.devices,
    pages: async () => [PAGE, BG],
    connect: async () => (connects++, { cdp: f.cdp, webkit }),
    screenshot: async (dev) => {
      const d = state.devices.find((x) => x.id === dev)!;
      const e = state.shotError.get(d.id);
      if (e) throw e;
      return d.rotation % 180 ? png(d.height, d.width) : png(d.width, d.height);
    },
    touch: async (dev, x, y, down) => {
      // 第一下按得下去，之后的移动发不出去；抬起照常
      if (state.touchError && down && state.touches.length) throw state.touchError;
      state.touches.push(`${dev} ${x},${y} ${down ? "down" : "up"}`);
    },
    key: async (dev, key) => void state.keys.push(`${dev} ${key}`),
    text: async (dev, text) => void state.texts.push(`${dev} ${text}`),
    // 像 iOS 模拟器那样：转完过一会儿才报新方向
    rotate: async (dev) => void setTimeout(() => (state.devices.find((x) => x.id === dev)!.rotation = 90), 150),
    getClipboard: async (dev) => state.clips.get(dev) ?? "",
    setClipboard: async (dev, text) => void state.clips.set(dev, text),
    logs: async (dev, f, limit) => {
      state.logAsks.push({ dev, f, limit });
      return [{ n: 1, time: "12-29 10:00:00.000", pid: 7, tid: 7, level: "E", tag: "App", msg: "boom" }];
    },
    uiTree: async (dev) => {
      const t = state.trees.get(dev);
      if (!t) throw new Error("界面一直在动（动画、视频），读不到元素");
      return t;
    },
    openUrl: async (dev, url) => void state.opened.push(`${dev} open ${url}`),
    launchApp: async (dev, app) => void state.opened.push(`${dev} launch ${app}`),
    terminateApp: async (dev, app) => void state.opened.push(`${dev} terminate ${app}`),
    resize: async (_png, width, height) => (state.resized.push(`${width}x${height}`), png(width, height, 1)),
    used: (dev, who) => void state.used.push(`${dev} ${who.client}`),
    named: (who) => void state.named.push(`${who.task}`),
  };
  const tools = createMcpTools(deps, { findWaitMs });
  const run = (name: string, args: Record<string, unknown> = {}) => tools.find((t) => t.name === name)!.run(args, ME);
  return { f, run, tools, connects: () => connects, deps, state };
}
const text = (c: Array<{ type: string; text?: string }>) => c.map((x) => x.text).join("\n");

test("name_session：记下这个会话在做什么并通知页面，太长的截短；每次调工具记下它刚做的操作，输入的文字不记", async () => {
  const s = setup(false);
  const who = { client: "omp" } as import("../src/mcp.ts").McpClient;
  const call = (name: string, args: Record<string, unknown>) => s.tools.find((t) => t.name === name)!.run(args, who);
  await call("name_session", { name: `  查蚂蚁未关闭的工单${"很长".repeat(30)}` });
  assert.equal(who.task?.length, 40);
  assert.ok(who.task?.startsWith("查蚂蚁未关闭的工单"));
  assert.deepEqual(s.state.named, [who.task]);
  assert.equal(who.doing, undefined, "起名字不算一步操作");
  await assert.rejects(call("name_session", { name: " " }), /name 要是一段文字/);
  await call("type_text", { text: "my-password" });
  assert.equal(who.doing, "type_text");
  await call("press_key", { key: "GoBack" });
  assert.equal(who.doing, "press_key GoBack");
});

test("describeCall：认得出这一步的参数才带上，链接不带问号后面的部分", () => {
  assert.equal(describeCall("tap", { text: "Wealth" }), 'tap "Wealth"');
  assert.equal(describeCall("tap", { text: "一段很长很长很长很长很长很长很长的按钮文字" }), 'tap "一段很长很长很长很长很长很长很长的按钮文…"');
  assert.equal(describeCall("tap", { id: "com.a:id/btn_login" }), "tap #btn_login");
  assert.equal(describeCall("tap", { x: 120, y: 300 }), "tap 120,300");
  assert.equal(describeCall("open_url", { url: "lb://deposit/records?token=secret" }), "open_url lb://deposit/records");
  assert.equal(describeCall("launch_app", { app: "com.example.app" }), "launch_app com.example.app");
  assert.equal(describeCall("evaluate", { expression: "document.cookie" }), "evaluate");
  assert.equal(describeCall("ui_tree", {}), "ui_tree");
});

test("device_status 说选中的设备；没有设备时直接说没连", async () => {
  const s = setup(false);
  assert.match(text(await s.run("device_status")), /Pixel 8.*android/s);
  s.state.devices = [];
  await assert.rejects(s.run("device_status"), /没有连接设备/);
});

test("device 参数：可以给 id 或名字；不给是选中的那台；写错、重名、都没选中时说页面上有哪些设备", async () => {
  const s = setup(false);
  s.state.devices = [s.state.a, s.state.b];
  assert.deepEqual(JSON.parse(text(await s.run("list_devices"))).map((d: McpDevice) => [d.id, d.selected]), [["emulator-5554", true], ["SIM-B", false]]);
  assert.match(text(await s.run("device_status")), /Pixel 8/);
  assert.match(text(await s.run("device_status", { device: "SIM-B" })), /iPhone 16/);
  assert.match(text(await s.run("device_status", { device: "iPhone 16" })), /SIM-B/);
  await assert.rejects(s.run("device_status", { device: "Pixel 9" }), /页面上没有这台设备：Pixel 9[\s\S]*SIM-B  iPhone 16/);
  s.state.b.name = "Pixel 8";
  await assert.rejects(s.run("device_status", { device: "Pixel 8" }), /有 2 台设备叫 Pixel 8，用 id 指定/);
  s.state.a.selected = false;
  await assert.rejects(s.run("device_status"), /没有选中的设备，用 device 参数指定/);
});

test("screenshot：带上截图的像素尺寸；大屏幕缩到 AI 客户端不会再缩的大小，小的原样给", async () => {
  const s = setup(false);
  const big = await s.run("screenshot");
  assert.deepEqual(JSON.parse(big[0].type === "text" ? big[0].text : ""), { device: "emulator-5554", name: "Pixel 8", width: 706, height: 1568, rotation: 0 });
  assert.deepEqual(s.state.resized, ["706x1568"]);
  assert.deepEqual(big[1], { type: "image", data: png(706, 1568, 1).toString("base64"), mimeType: "image/png" });
  s.state.a.width = 720;
  s.state.a.height = 1280;
  const small = await s.run("screenshot");
  assert.deepEqual(s.state.resized, ["706x1568"], "不超的不用缩");
  assert.deepEqual(small[1], { type: "image", data: png(720, 1280).toString("base64"), mimeType: "image/png" });
});

test("screenshot 的 device 填 all：页面上每台一张，各带设备名；一台截不出来只说它的原因，别的照给", async () => {
  const s = setup(false);
  s.state.devices = [s.state.a, s.state.b];
  s.state.shotError.set("SIM-B", new Error("模拟器没有回应"));
  const out = await s.run("screenshot", { device: "all" });
  assert.deepEqual(out.map((c) => c.type), ["text", "image", "text"]);
  assert.equal(JSON.parse(text([out[0]])).device, "emulator-5554");
  assert.deepEqual(JSON.parse(text([out[2]])), { device: "SIM-B", name: "iPhone 16", error: "模拟器没有回应" });
  s.state.shotError.clear();
  const both = await s.run("screenshot", { device: "all" });
  assert.deepEqual(both.map((c) => c.type), ["text", "image", "text", "image"]);
  assert.equal(JSON.parse(text([both[2]])).name, "iPhone 16");
});

test("tap：坐标是截图上的像素，换算回设备的像素；没截过图、超出截图范围时不点", async () => {
  const s = setup(false);
  await assert.rejects(s.run("tap", { x: 10, y: 10 }), /先调 ui_tree 或 screenshot/);
  await s.run("screenshot");
  // 截图 706×1568，设备 1080×2400：正中间还是正中间
  await s.run("tap", { x: 353, y: 784, durationMs: 10 });
  assert.deepEqual(s.state.touches, ["emulator-5554 540,1200 down", "emulator-5554 540,1200 up"]);
  await assert.rejects(s.run("tap", { x: 706, y: 10 }), /超出了截图范围 706×1568/);
  await assert.rejects(s.run("tap", { x: "1", y: 10 }), /x 要是数字/);
  assert.equal(s.state.touches.length, 2);
});

test("tap：分屏里各台设备按各自的截图算，点到指定的那台", async () => {
  const s = setup(false);
  s.state.devices = [s.state.a, s.state.b];
  await s.run("screenshot", { device: "all" });
  await s.run("tap", { device: "SIM-B", x: 0, y: 0, durationMs: 10 });
  await assert.rejects(s.run("tap", { device: "SIM-C", x: 0, y: 0 }), /页面上没有这台设备/);
  assert.deepEqual(s.state.touches, ["SIM-B 0,0 down", "SIM-B 0,0 up"]);
});

test("rotate 等设备报回新方向再回话；转屏后旧截图的坐标不能再用，要求重新截图；横屏截图的坐标按转过的方向换算", async () => {
  const s = setup(false);
  await s.run("screenshot");
  assert.deepEqual(JSON.parse(text(await s.run("rotate"))), { rotation: 90 });
  await assert.rejects(s.run("tap", { x: 10, y: 10 }), /转了方向或换了屏幕，重新调 ui_tree 或 screenshot/);
  const shot = JSON.parse(text([(await s.run("screenshot"))[0]]));
  assert.deepEqual([shot.width, shot.height, shot.rotation], [1568, 706, 90]);
  // 顺时针转了 90° 的设备：截图左上角是竖屏面板的左下角
  await s.run("tap", { x: 0, y: 0, durationMs: 10 });
  assert.deepEqual(s.state.touches, ["emulator-5554 0,2399 down", "emulator-5554 0,2399 up"]);
});

test("截图那一刻正在转屏（图的横竖和设备方向对不上）：不给这张图，也不记它的坐标", async () => {
  const s = setup(false);
  s.deps.screenshot = async () => png(2400, 1080);
  await assert.rejects(s.run("screenshot"), /Pixel 8 正在转屏/);
  await assert.rejects(s.run("tap", { x: 1, y: 1 }), /先调 ui_tree 或 screenshot/);
});

const el = (o: Partial<UiNode>): UiNode => ({ type: "TextView", text: "", desc: "", value: "", id: "", bounds: [0, 0, 0, 0], clickable: false, enabled: true, parent: -1, ...o });
// 1080×2400 的屏：一个只起包裹作用的布局，里面两个同名的「确定」、一个带 id 的图标按钮、一个禁用的按钮
const SCREEN: UiTree = {
  width: 1080,
  height: 2400,
  nodes: [
    el({ type: "FrameLayout", id: "com.a:id/root", bounds: [0, 0, 1080, 2400] }),
    el({ type: "Button", text: "确定", id: "com.a:id/ok", bounds: [100, 1000, 500, 1200], clickable: true, parent: 0 }),
    el({ type: "Button", text: "确定", id: "com.a:id/ok2", bounds: [600, 1000, 1000, 1200], clickable: true, parent: 0 }),
    el({ type: "ImageButton", desc: "返回", id: "com.a:id/back", bounds: [0, 100, 153, 253], clickable: true, parent: 0 }),
    el({ type: "Button", text: "提交订单", bounds: [100, 2000, 980, 2200], clickable: true, enabled: false, parent: 0 }),
  ],
};

test("ui_tree：列出屏幕上的元素，范围换成和截图同一套坐标；只起包裹作用的布局不列；没有的字段不给", async () => {
  const s = setup(false);
  s.state.trees.set("emulator-5554", SCREEN);
  // 1080×2400 的图会缩到 706×1568：元素的范围跟着缩
  assert.deepEqual(JSON.parse(text(await s.run("ui_tree"))), {
    device: "emulator-5554", name: "Pixel 8", width: 706, height: 1568, rotation: 0,
    elements: [
      { type: "Button", text: "确定", id: "com.a:id/ok", bounds: [65, 654, 327, 784], clickable: true },
      { type: "Button", text: "确定", id: "com.a:id/ok2", bounds: [392, 654, 654, 784], clickable: true },
      { type: "ImageButton", desc: "返回", id: "com.a:id/back", bounds: [0, 65, 100, 165], clickable: true },
      { type: "Button", text: "提交订单", bounds: [65, 1307, 641, 1438], clickable: true, disabled: true },
    ],
  });
  assert.deepEqual(s.state.used, ["emulator-5554 claude-code"]);
});

test("ui_tree 之后不用截图就能按它给的坐标点，和按截图点落在同一个位置", async () => {
  const s = setup(false);
  s.state.trees.set("emulator-5554", SCREEN);
  await s.run("ui_tree");
  await s.run("tap", { x: 50, y: 115, durationMs: 10 });
  await s.run("screenshot");
  await s.run("tap", { x: 50, y: 115, durationMs: 10 });
  assert.equal(s.state.touches[0], s.state.touches[2]);
  assert.match(s.state.touches[0], /^emulator-5554 7[67],17[56] down$/);
});

test("ui_tree：元素太多时只给前面放得下的，说还有几个没给", async () => {
  const s = setup(false);
  const many = Array.from({ length: 2000 }, (_, i) => el({ text: `第 ${i} 行 ${"字".repeat(40)}`, bounds: [0, i, 1080, i + 1] }));
  s.state.trees.set("emulator-5554", { width: 1080, height: 2400, nodes: many });
  const out = text(await s.run("ui_tree"));
  const r = JSON.parse(out);
  assert.ok(out.length < 52_000, `结果 ${out.length} 字`);
  assert.equal(r.elements.length + r.omitted, 2000);
  assert.equal(r.elements[0].text.startsWith("第 0 行"), true);
});

test("tap 给 text 或 id：点那个元素的中间，回话里说点的是哪个；不用先截图", async () => {
  const s = setup(false);
  s.state.trees.set("emulator-5554", SCREEN);
  assert.deepEqual(JSON.parse(text(await s.run("tap", { text: "返回", durationMs: 10 }))), { tapped: { type: "ImageButton", desc: "返回", id: "com.a:id/back", bounds: [0, 65, 100, 165], clickable: true } });
  // 元素在设备上是 [0,100]–[153,253]，中间约 (76,176)
  assert.match(s.state.touches[0], /^emulator-5554 7[567],17[567] down$/);
  assert.match(s.state.touches[1], / up$/);
  await s.run("tap", { id: "ok2", durationMs: 10 });
  assert.match(s.state.touches[2], /^emulator-5554 (79\d|80\d),(109\d|110\d) down$/);
  await s.run("tap", { text: "确定", id: "com.a:id/ok", durationMs: 10 });
  assert.match(s.state.touches[4], /^emulator-5554 (29\d|30\d),(109\d|110\d) down$/);
});

test("tap 给 text 或 id：有好几个、一个都没有时不点，列出候选；读不出元素时把原因说出来", async () => {
  const s = setup(false);
  s.state.trees.set("emulator-5554", SCREEN);
  await assert.rejects(s.run("tap", { text: "确定" }), /有 2 个文字是「确定」的元素，没有点[\s\S]*"id":"com\.a:id\/ok"[\s\S]*"id":"com\.a:id\/ok2"/);
  await assert.rejects(s.run("tap", { text: "提交" }), /没有文字是「提交」的元素，没有点。text、id 要整个相等[\s\S]*"text":"提交订单"/);
  await assert.rejects(s.run("tap", { id: "nope" }), /没有id 是 nope的元素，没有点。用 ui_tree 看屏幕上有什么/);
  await assert.rejects(s.run("tap", { text: "确定", x: 1, y: 1 }), /text、id 和 x、y 只给一种/);
  await assert.rejects(s.run("tap", {}), /给 text 或 id（点界面元素），或者给 x 和 y/);
  await assert.rejects(s.run("tap", { text: "  " }), /text 要是一段文字/);
  assert.deepEqual(s.state.touches, []);
  s.state.trees.clear();
  await assert.rejects(s.run("tap", { text: "确定" }), /界面一直在动/);
  await assert.rejects(s.run("ui_tree"), /界面一直在动/);
});

test("tap 给 text 或 id：元素还没出来时等一会儿，出来了就点；等到头还没有才说找不到，有好几个时不等", async () => {
  const s = setup(false, undefined, 1500);
  s.state.trees.set("emulator-5554", { ...SCREEN, nodes: [] });
  setTimeout(() => s.state.trees.set("emulator-5554", SCREEN), 400);
  const t0 = Date.now();
  assert.match(text(await s.run("tap", { text: "返回", durationMs: 10 })), /"desc":"返回"/);
  assert.ok(Date.now() - t0 >= 300, "界面出来之前在等");
  assert.equal(s.state.touches.length, 2);
  const t1 = Date.now();
  await assert.rejects(s.run("tap", { text: "确定" }), /有 2 个/);
  assert.ok(Date.now() - t1 < 300, "有好几个时马上说");
  const t2 = Date.now();
  await assert.rejects(s.run("tap", { text: "没有这个" }), /没有文字是「没有这个」的元素/);
  assert.ok(Date.now() - t2 >= 1500, "等到头才说找不到");
  // 等的时候读不出来（App 还没回应）也接着等：后来读出来了照样点
  s.state.trees.clear();
  setTimeout(() => s.state.trees.set("emulator-5554", SCREEN), 400);
  assert.match(text(await s.run("tap", { id: "back", durationMs: 10 })), /"desc":"返回"/);
});

test("ui_tree、按元素点：元素的横竖和设备方向对不上（正在转屏）时不给，也不记坐标", async () => {
  const s = setup(false);
  s.state.trees.set("emulator-5554", { ...SCREEN, width: 2400, height: 1080 });
  await assert.rejects(s.run("ui_tree"), /Pixel 8 正在转屏/);
  await assert.rejects(s.run("tap", { x: 1, y: 1 }), /先调 ui_tree 或 screenshot/);
});

test("open_url、launch_app、terminate_app 发到指定的设备；链接没带协议时不发", async () => {
  const s = setup(false);
  s.state.devices = [s.state.a, s.state.b];
  await s.run("open_url", { url: " lb://deposit/records " });
  await s.run("open_url", { device: "SIM-B", url: "https://example.com/a?b=1" });
  await s.run("launch_app", { device: "SIM-B", app: "com.example.app" });
  await s.run("terminate_app", { app: "com.example.app" });
  assert.deepEqual(s.state.opened, ["emulator-5554 open lb://deposit/records", "SIM-B open https://example.com/a?b=1", "SIM-B launch com.example.app", "emulator-5554 terminate com.example.app"]);
  await assert.rejects(s.run("open_url", { url: "example.com/a" }), /url 要带协议/);
  await assert.rejects(s.run("open_url", {}), /url 要是一段文字/);
  await assert.rejects(s.run("launch_app", { app: 3 }), /app 要是一段文字/);
  assert.equal(s.state.opened.length, 4);
});

test("swipe：按下、一路移动、抬起；中途发不出去也把手指抬起来", async () => {
  const s = setup(false);
  s.state.a.width = 720;
  s.state.a.height = 1280;
  await s.run("screenshot");
  await s.run("swipe", { x1: 100, y1: 1000, x2: 100, y2: 200, durationMs: 50 });
  assert.equal(s.state.touches[0], "emulator-5554 100,1000 down");
  assert.equal(s.state.touches.at(-2), "emulator-5554 100,200 down");
  assert.equal(s.state.touches.at(-1), "emulator-5554 100,200 up");
  assert.ok(s.state.touches.length >= 4);
  s.state.touches.length = 0;
  s.state.touchError = new Error("设备断开了");
  await assert.rejects(s.run("swipe", { x1: 100, y1: 1000, x2: 100, y2: 200, durationMs: 50 }), /设备断开了/);
  assert.deepEqual(s.state.touches, ["emulator-5554 100,1000 down", "emulator-5554 100,1000 up"]);
});

test("type_text、press_key 发到指定设备；不认识的键说有哪些键", async () => {
  const s = setup(false);
  await s.run("type_text", { text: "你好" });
  await s.run("press_key", { key: "GoBack" });
  assert.deepEqual([s.state.texts, s.state.keys], [["emulator-5554 你好"], ["emulator-5554 GoBack"]]);
  await assert.rejects(s.run("press_key", { key: "F13" }), /不认识的按键：F13。能按的键：GoBack、/);
  await assert.rejects(s.run("type_text", {}), /缺少 text/);
});

test("剪贴板：set_clipboard 写进去，get_clipboard 读出来", async () => {
  const s = setup(false);
  await s.run("set_clipboard", { text: "https://example.com" });
  assert.equal(text(await s.run("get_clipboard")), "https://example.com");
});

test("read_logs：过滤条件和行数交给网关，默认 200 行、最多 1000 行；每行是「时间 pid 级别 tag: 内容」；参数不对不去读", async () => {
  const s = setup(false);
  assert.equal(text(await s.run("read_logs", { app: "com.example.app", level: "E", text: "boom", limit: 5000 })), "12-29 10:00:00.000 7 E App: boom");
  await s.run("read_logs");
  assert.deepEqual(s.state.logAsks, [
    { dev: "emulator-5554", f: { pkg: "com.example.app", level: "E", text: "boom" }, limit: 1000 },
    { dev: "emulator-5554", f: { pkg: null, level: "V", text: "" }, limit: 200 },
  ]);
  await assert.rejects(s.run("read_logs", { level: "X" }), /参数不对/);
  assert.equal(s.state.logAsks.length, 2);
});

test("用了哪台设备就在页面上标出这个 AI 会话；只是看设备列表、设备状态不算在用", async () => {
  const s = setup(false);
  s.state.devices = [s.state.a, s.state.b];
  await s.run("list_devices");
  await s.run("device_status", { device: "SIM-B" });
  assert.deepEqual(s.state.used, []);
  await s.run("screenshot", { device: "SIM-B" });
  await s.run("press_key", { key: "GoHome" });
  assert.deepEqual(s.state.used, ["SIM-B claude-code", "emulator-5554 claude-code"]);
  s.state.used.length = 0;
  await s.run("screenshot", { device: "all" });
  assert.deepEqual(s.state.used, ["emulator-5554 claude-code", "SIM-B claude-code"]);
});

test("设备不在页面上了：它的 H5 调试连接关掉", async () => {
  const s = setup(false, () => ({ result: { value: 1 } }));
  s.state.devices = [s.state.a, s.state.b];
  await s.run("evaluate", { expression: "1" });
  assert.equal(s.f.closes, 0);
  s.state.devices = [{ ...s.state.b, selected: true }];
  await s.run("device_status");
  assert.equal(s.f.closes, 1);
});

test("list_pages 列出页面的 page 参数、标题、地址和是否在前台", async () => {
  const s = setup(false);
  const out = JSON.parse(text(await s.run("list_pages")));
  assert.deepEqual(out, [
    { page: "webview_devtools_remote_1/p1", title: "Demo", url: "https://example.com/", visible: true, app: "com.example" },
    { page: "webview_devtools_remote_1/p2", title: "", url: "about:blank", visible: false, app: "com.example" },
  ]);
});

test("evaluate（Android）：awaitPromise、returnByValue 交给页面，返回 JSON；异常时工具失败带说明", async () => {
  const s = setup(false, (method, params) =>
    params?.expression === "boom()" ? { result: { type: "object" }, exceptionDetails: { text: "Uncaught", exception: { description: "ReferenceError: boom is not defined" } } } : { result: { type: "object", value: { a: 1 } } },
  );
  assert.equal(text(await s.run("evaluate", { expression: "({a:1})" })), '{"a":1}');
  const call = s.f.calls.find((c) => c.method === "Runtime.evaluate")!;
  assert.deepEqual(call.params, { expression: "({a:1})", returnByValue: true, awaitPromise: true });
  await assert.rejects(s.run("evaluate", { expression: "boom()" }), /ReferenceError: boom is not defined/);
  // 没给 page 时用唯一在前台的页面；同一页面只连一次
  assert.equal(s.connects(), 1);
});

test("evaluate（iOS）：WebKit 没有 awaitPromise 参数：先拿对象，Promise 用 awaitPromise 等，对象用 callFunctionOn 按值取回；wasThrown 当异常", async () => {
  const s = setup(true, (method, params) => {
    if (method === "Runtime.evaluate" && params.expression === "fetchIt()") return { result: { type: "object", className: "Promise", objectId: "o1" }, wasThrown: false };
    if (method === "Runtime.awaitPromise") return { result: { type: "number", value: 42 }, wasThrown: false };
    if (method === "Runtime.evaluate" && params.expression === "({a:1})") return { result: { type: "object", className: "Object", objectId: "o2" }, wasThrown: false };
    if (method === "Runtime.callFunctionOn") return { result: { type: "object", value: { a: 1 } }, wasThrown: false };
    if (method === "Runtime.evaluate" && params.expression === "1+1") return { result: { type: "number", value: 2 }, wasThrown: false };
    if (method === "Runtime.evaluate" && params.expression === "bad") return { result: { type: "object", description: "TypeError: x" }, wasThrown: true };
    return {};
  });
  assert.equal(text(await s.run("evaluate", { expression: "fetchIt()" })), "42");
  const ev = s.f.calls.find((c) => c.method === "Runtime.evaluate")!.params;
  assert.match(ev.objectGroup, /^droidpier-mcp-\d+$/);
  assert.deepEqual(ev, { expression: "fetchIt()", objectGroup: ev.objectGroup, returnByValue: false });
  assert.deepEqual(s.f.calls.find((c) => c.method === "Runtime.awaitPromise")!.params, { promiseObjectId: "o1", returnByValue: true });
  assert.equal(text(await s.run("evaluate", { expression: "({a:1})" })), '{"a":1}');
  assert.deepEqual(s.f.calls.find((c) => c.method === "Runtime.callFunctionOn")!.params, { objectId: "o2", functionDeclaration: "function () { return this; }", returnByValue: true });
  assert.equal(text(await s.run("evaluate", { expression: "1+1" })), "2");
  await assert.rejects(s.run("evaluate", { expression: "bad" }), /TypeError: x/);
  assert.ok(s.f.calls.some((c) => c.method === "Runtime.releaseObjectGroup" && c.params.objectGroup === ev.objectGroup));
});

test("page 参数：写错时说有哪些页面；不给且前台不止一个页面时要求指定", async () => {
  const s = setup(false);
  await assert.rejects(s.run("evaluate", { page: "nope/1", expression: "1" }), /没有这个页面.*webview_devtools_remote_1\/p1/s);
  s.deps.pages = async () => [PAGE, { ...PAGE, id: "p3" }];
  await assert.rejects(s.run("evaluate", { expression: "1" }), /前台有 2 个页面/);
});

test("console_logs（Android）：连上后开 Runtime 收集 console 和未捕获异常，按序号增量取", async () => {
  const s = setup(false, () => ({ result: { value: 1 } }));
  const first = JSON.parse(text(await s.run("console_logs", {})));
  assert.deepEqual(first, { next: 0, logs: [] });
  assert.ok(s.f.calls.some((c) => c.method === "Runtime.enable"));
  s.f.emit("Runtime.consoleAPICalled", { type: "log", args: [{ type: "string", value: "hello" }, { type: "number", value: 2 }] });
  s.f.emit("Runtime.consoleAPICalled", { type: "error", args: [{ type: "object", description: "Error: x" }] });
  s.f.emit("Runtime.exceptionThrown", { exceptionDetails: { text: "Uncaught", exception: { description: "TypeError: y" } } });
  const all = JSON.parse(text(await s.run("console_logs", {})));
  assert.deepEqual(all.logs.map((l: any) => [l.seq, l.level, l.text]), [[0, "log", "hello 2"], [1, "error", "Error: x"], [2, "error", "TypeError: y"]]);
  const more = JSON.parse(text(await s.run("console_logs", { since: 2 })));
  assert.deepEqual(more.logs.map((l: any) => l.seq), [2]);
  assert.equal(more.next, 3);
});

test("console_logs：带 since 一次放不下时先给旧的，next 停在没给的那条，照着 next 取能取全；单条太长只截这一条", async () => {
  const s = setup(false);
  await s.run("console_logs");
  const log = (value: string) => s.f.emit("Runtime.consoleAPICalled", { type: "log", args: [{ type: "string", value }] });
  for (let i = 0; i < 120; i++) log(`${i}:${"x".repeat(1000)}`);
  log("y".repeat(200_000));
  log("last");
  const seen: string[] = [];
  let since = 0;
  for (let calls = 0; ; calls++) {
    assert.ok(calls < 10, "一直没取完");
    const out = JSON.parse(text(await s.run("console_logs", { since })));
    for (const l of out.logs) seen.push(l.text);
    since = out.next;
    if (!out.more) break;
  }
  assert.equal(seen.length, 122);
  assert.deepEqual(seen.slice(0, 120).map((x) => x.split(":")[0]), Array.from({ length: 120 }, (_, i) => String(i)));
  assert.match(seen[120], /^y+…（共 200000 字，已截断）$/);
  assert.equal(seen[121], "last");
});

test("console_logs：不带 since 一次放不下时给最新的，omitted 是没给的旧日志条数，next 接着取只有新的", async () => {
  const s = setup(false);
  await s.run("console_logs");
  const log = (value: string) => s.f.emit("Runtime.consoleAPICalled", { type: "log", args: [{ type: "string", value }] });
  for (let i = 0; i < 119; i++) log(`${i}:${"x".repeat(1000)}`);
  log("boom");
  const raw = text(await s.run("console_logs"));
  assert.ok(raw.length < 51_000, String(raw.length));
  const out = JSON.parse(raw);
  assert.equal(out.logs.at(-1).text, "boom");
  assert.ok(out.omitted > 0);
  assert.deepEqual(out.logs.map((l: any) => l.seq), Array.from({ length: 120 - out.omitted }, (_, i) => out.omitted + i));
  assert.equal(out.next, 120);
  log("later");
  assert.deepEqual(JSON.parse(text(await s.run("console_logs", { since: out.next }))).logs.map((l: any) => l.text), ["later"]);
});

test("console_logs：一条日志转义后变长、脚本地址很长时，结果仍在上限附近", async () => {
  const a = setup(false);
  await a.run("console_logs");
  for (const value of ['{"a":"b"}'.repeat(10_000), "\u0001".repeat(60_000)]) a.f.emit("Runtime.consoleAPICalled", { type: "log", args: [{ type: "string", value }] });
  for (const since of [0, 1]) {
    const raw = text(await a.run("console_logs", { since }));
    assert.ok(raw.length < 51_000, String(raw.length));
    assert.match(JSON.parse(raw).logs[0].text, /已截断/);
  }
  const i = setup(true);
  await i.run("console_logs", {});
  i.f.emit("Console.messageAdded", { message: { level: "log", text: "hi", url: `data:text/javascript,${"x".repeat(400_000)}`, line: 3 } });
  const raw = text(await i.run("console_logs", {}));
  assert.ok(raw.length < 51_000, String(raw.length));
  assert.equal(JSON.parse(raw).logs[0].text, "hi");
  assert.match(JSON.parse(raw).logs[0].source, /^data:text\/javascript,x+…:3$/);
});

test("console_logs（iOS）：开 Console 域，收 Console.messageAdded", async () => {
  const s = setup(true);
  await s.run("console_logs", {});
  assert.ok(s.f.calls.some((c) => c.method === "Console.enable"));
  s.f.emit("Console.messageAdded", { message: { level: "warning", text: "careful", url: "https://example.com/a.js", line: 3 } });
  const out = JSON.parse(text(await s.run("console_logs", {})));
  assert.deepEqual(out.logs, [{ seq: 0, level: "warning", text: "careful", source: "https://example.com/a.js:3" }]);
});

test("连接断了下次重新连", async () => {
  const s = setup(false, () => ({ result: { value: 1 } }));
  await s.run("evaluate", { expression: "1" });
  s.f.end();
  await new Promise((r) => setTimeout(r, 0));
  await s.run("evaluate", { expression: "1" });
  assert.equal(s.connects(), 2);
});

test("连上后开 console 失败：关掉这条连接，不留着；下次重新连", async () => {
  let fail = true;
  const s = setup(false, (method) => {
    if (method === "Runtime.enable" && fail) throw new Error("页面没回话");
    return { result: { value: 1 } };
  });
  await assert.rejects(s.run("evaluate", { expression: "1" }), /页面没回话/);
  assert.equal(s.f.closes, 1);
  fail = false;
  await s.run("evaluate", { expression: "1" });
  assert.equal(s.connects(), 2);
});

test("evaluate（iOS）：每次执行用自己的对象组，同时执行的两个不会互相放掉对方的对象", async () => {
  const s = setup(true, (method, params) => (method === "Runtime.evaluate" ? { result: { type: "number", value: params.expression === "1" ? 1 : 2 } } : {}));
  await Promise.all([s.run("evaluate", { expression: "1" }), s.run("evaluate", { expression: "2" })]);
  const groups = s.f.calls.filter((c) => c.method === "Runtime.evaluate").map((c) => c.params.objectGroup);
  assert.equal(new Set(groups).size, 2);
  const released = s.f.calls.filter((c) => c.method === "Runtime.releaseObjectGroup").map((c) => c.params.objectGroup);
  assert.deepEqual(released.sort(), groups.sort());
});

test("console_logs（iOS）：调试连接重置后清掉已收的日志（重开 Console 时 WebKit 会把历史日志再发一遍），序号接着往上数", async () => {
  const s = setup(true);
  await s.run("console_logs", {});
  s.f.emit("Console.messageAdded", { message: { level: "log", text: "a" } });
  s.f.emit("Droidpier.channelReset", {});
  s.f.emit("Console.messageAdded", { message: { level: "log", text: "a" } });
  const out = JSON.parse(text(await s.run("console_logs", {})));
  assert.deepEqual(out.logs.map((l: any) => [l.seq, l.text]), [[1, "a"]]);
});
