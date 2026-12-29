import { test } from "node:test";
import assert from "node:assert/strict";
import { androidUiTree, iosUiTree, uiFind, uiList, type IosAxDump } from "../ui-tree.ts";

const node = (attrs: string, inner?: string) =>
  `<node index="0" ${attrs} package="com.a" checkable="false" checked="false" focusable="false" focused="false" scrollable="false" long-clickable="false" password="false" selected="false"${inner === undefined ? " />" : `>${inner}</node>`}`;
const dump = (rotation: number, body: string) => `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="${rotation}">${body}</hierarchy>UI hierchary dumped to: /dev/tty`;

// 一个登录页：外层布局只有 id，里面一个能点的容器套着同名文字、一个图标按钮、一个禁用的按钮、一个滚到屏幕外的项
const LOGIN = dump(0,
  node(`text="" resource-id="com.a:id/root" class="android.widget.FrameLayout" content-desc="" clickable="false" enabled="true" bounds="[0,0][1080,2340]"`,
    node(`text="" resource-id="com.a:id/row" class="android.widget.LinearLayout" content-desc="Sign in" clickable="true" enabled="true" bounds="[100,200][980,320]"`,
      node(`text="Sign in" resource-id="com.a:id/row_title" class="android.widget.TextView" content-desc="" clickable="false" enabled="true" bounds="[120,220][400,300]"`)) +
    node(`text="" resource-id="com.a:id/back" class="android.widget.ImageButton" content-desc="Back &amp; close" clickable="true" enabled="true" bounds="[0,60][120,180]"`) +
    node(`text="Sign in with &quot;SSO&quot;&#10;(beta)" resource-id="" class="android.widget.Button" content-desc="" clickable="true" enabled="false" bounds="[100,400][980,520]"`) +
    node(`text="" resource-id="com.a:id/avatar" class="android.widget.ImageView" content-desc="" clickable="false" enabled="true" bounds="[400,600][680,880]"`) +
    node(`text="Sign in" resource-id="com.a:id/offscreen" class="android.widget.TextView" content-desc="" clickable="false" enabled="true" bounds="[0,2340][1080,2500]"`)));

test("androidUiTree 读出每个元素的类型、文字、id、范围和父子关系，转义的字符还原", () => {
  const t = androidUiTree(LOGIN, { width: 1080, height: 2340 });
  assert.deepEqual({ width: t.width, height: t.height }, { width: 1080, height: 2340 });
  assert.deepEqual(t.nodes.map((n) => [n.type, n.parent]), [["FrameLayout", -1], ["LinearLayout", 0], ["TextView", 1], ["ImageButton", 0], ["Button", 0], ["ImageView", 0], ["TextView", 0]]);
  assert.deepEqual(t.nodes[3], { type: "ImageButton", text: "", desc: "Back & close", value: "", id: "com.a:id/back", bounds: [0, 60, 120, 180], clickable: true, enabled: true, parent: 0 });
  assert.equal(t.nodes[4].text, 'Sign in with "SSO"\n(beta)');
  assert.equal(t.nodes[4].enabled, false);
});

test("androidUiTree 在设备横着时把屏幕宽高对调", () => {
  const t = androidUiTree(dump(1, node(`text="A" resource-id="" class="android.widget.TextView" content-desc="" clickable="false" enabled="true" bounds="[0,0][2340,1080]"`)), { width: 1080, height: 2340 });
  assert.deepEqual({ width: t.width, height: t.height }, { width: 2340, height: 1080 });
});

test("androidUiTree 在输出里没有元素时说明原因", () => {
  assert.throws(() => androidUiTree("ERROR: could not get idle state.\n", { width: 1, height: 1 }), /界面一直在动/);
  assert.throws(() => androidUiTree("java.lang.SecurityException: nope", { width: 1, height: 1 }), /读不到界面元素：java\.lang\.SecurityException: nope/);
  assert.throws(() => androidUiTree("", { width: 1, height: 1 }), /设备没有输出/);
});

test("uiList 只列有文字、能点或带 id 的最末一层，屏幕外的不列，露出一半的裁到屏幕以内", () => {
  const t = androidUiTree(LOGIN, { width: 1080, height: 2340 });
  // 外层布局（只有 id、里面还有元素）和屏幕外的那项不在
  assert.deepEqual(uiList(t).map((h) => h.node.id || h.node.text), ["com.a:id/row", "com.a:id/row_title", "com.a:id/back", 'Sign in with "SSO"\n(beta)', "com.a:id/avatar"]);
  const half = androidUiTree(dump(0, node(`text="Half" resource-id="" class="android.widget.TextView" content-desc="" clickable="false" enabled="true" bounds="[-40,2300][1200,2400]"`)), { width: 1080, height: 2340 });
  assert.deepEqual(uiList(half).map((h) => h.bounds), [[0, 2300, 1080, 2340]]);
});

test("uiFind 按文字找：能点的容器和里面的同名文字算一个，留里面的；屏幕外的不算", () => {
  const t = androidUiTree(LOGIN, { width: 1080, height: 2340 });
  const r = uiFind(t, { text: " Sign in " });
  assert.deepEqual(r.hits.map((h) => h.node.id), ["com.a:id/row_title"]);
  assert.deepEqual(r.near, []);
});

test("uiFind 按 id 找：整个 id 或「:id/」后面那段都行，也找得到没列出来的外层布局", () => {
  const t = androidUiTree(LOGIN, { width: 1080, height: 2340 });
  assert.deepEqual(uiFind(t, { id: "back" }).hits.map((h) => h.node.desc), ["Back & close"]);
  assert.deepEqual(uiFind(t, { id: "com.a:id/back" }).hits.length, 1);
  assert.deepEqual(uiFind(t, { id: "root" }).hits.map((h) => h.node.type), ["FrameLayout"]);
  // 文字和 id 都给时都要符合
  assert.deepEqual(uiFind(t, { id: "back", text: "Sign in" }).hits, []);
});

test("uiFind 找不到整个相等的时候不点近似的，只在 near 里列出包含这段字的", () => {
  const t = androidUiTree(LOGIN, { width: 1080, height: 2340 });
  const r = uiFind(t, { text: "sign" });
  assert.deepEqual(r.hits, []);
  assert.deepEqual(r.near.map((h) => h.node.id || h.node.text), ["com.a:id/row_title", 'Sign in with "SSO"\n(beta)']);
  assert.deepEqual(uiFind(t, { id: "ava" }).near.map((h) => h.node.id), ["com.a:id/avatar"]);
  assert.deepEqual(uiFind(t, { text: "nothing like this" }), { hits: [], near: [] });
});

test("uiFind 有几个不相干的同名元素时都给出来", () => {
  const two = androidUiTree(dump(0,
    node(`text="OK" resource-id="com.a:id/a" class="android.widget.Button" content-desc="" clickable="true" enabled="true" bounds="[0,0][100,100]"`) +
    node(`text="OK" resource-id="com.a:id/b" class="android.widget.Button" content-desc="" clickable="true" enabled="true" bounds="[0,200][100,300]"`)), { width: 1080, height: 2340 });
  assert.deepEqual(uiFind(two, { text: "OK" }).hits.map((h) => h.node.id), ["com.a:id/a", "com.a:id/b"]);
});

test("iosUiTree 把点换成像素，按类型算能不能点，应用的名字不当成界面上的文字", () => {
  const ax: IosAxDump = {
    scale: 3,
    nodes: [
      { role: "AXApplication", label: "设置", frame: [0, 0, 402, 874], enabled: true, parent: -1 },
      { role: "AXHeading", label: "设置", frame: [16, 104, 65, 41], enabled: true, parent: 0 },
      { role: "AXButton", label: "通用", id: "com.apple.settings.general", frame: [20, 322, 362, 44], enabled: true, parent: 0 },
      { role: "AXTextField", label: "搜索", value: "wifi", frame: [16, 153, 370, 36.5], enabled: false, parent: 0 },
      { role: "AXStaticText", label: "same", value: "same", frame: [0, 500, 10, 10], enabled: true, parent: 0 },
    ],
  };
  const t = iosUiTree(ax, { width: 1206, height: 2622 });
  assert.deepEqual(t.nodes[2], { type: "Button", text: "通用", desc: "", value: "", id: "com.apple.settings.general", bounds: [60, 966, 1146, 1098], clickable: true, enabled: true, parent: 0 });
  assert.deepEqual(t.nodes[3], { type: "TextField", text: "搜索", desc: "", value: "wifi", id: "", bounds: [48, 459, 1158, 569], clickable: true, enabled: false, parent: 0 });
  assert.equal(t.nodes[4].value, "");
  // 应用也叫「设置」，但界面上只有标题那一个
  assert.deepEqual(uiFind(t, { text: "设置" }).hits.map((h) => h.node.type), ["Heading"]);
  assert.deepEqual(uiFind(t, { text: "wifi" }).hits.map((h) => h.node.type), ["TextField"]);
  assert.deepEqual(uiList(t).map((h) => h.node.type), ["Heading", "Button", "TextField", "StaticText"]);
});
