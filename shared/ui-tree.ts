// 界面元素：Android 的 uiautomator dump、iOS 模拟器的辅助功能元素（gateway/native/simhelper.m 的 tree 模式）整理成同一种列表。
// 网关的 MCP 工具（gateway/src/mcp-tools.ts）用它列元素、按文字或 id 找要点的那一个。

/** [左，上，右，下]，屏幕像素，方向同截图。 */
export type Bounds = [number, number, number, number];

/** 界面上的一个元素。 */
export type UiNode = {
  /** Android 是类名的最后一段（Button、TextView），iOS 是辅助功能的类型去掉 AX（Button、StaticText）。 */
  type: string;
  /** 显示的文字：Android 的 text，iOS 的 label。 */
  text: string;
  /** Android 的 content-desc（图标按钮的名字）；iOS 没有。 */
  desc: string;
  /** iOS 的 value（输入框里的字、开关的状态）；Android 没有。 */
  value: string;
  /** Android 的 resource-id，iOS 的 accessibilityIdentifier。 */
  id: string;
  bounds: Bounds;
  clickable: boolean;
  enabled: boolean;
  /** 父元素在列表里的位置；最上面一层是 -1。 */
  parent: number;
};

/** 一屏的元素，父在子前面；width、height 是 bounds 所在的屏幕大小（同截图原图）。 */
export type UiTree = { width: number; height: number; nodes: UiNode[] };

/** 在屏幕里的一个元素；bounds 已经裁到屏幕以内。 */
export type UiHit = { node: UiNode; bounds: Bounds };

type Size = { width: number; height: number };

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e: string) => {
    if (e[0] !== "#") return ENTITY[e] ?? m;
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });

/**
 * uiautomator dump 的输出 → 元素。natural 是设备没转时的屏幕像素（wm size）；dump 自己带着当时的方向，横着时宽高对调。
 * 输出里没有元素时抛错，说明原因（界面一直在动时 uiautomator 等不到静止）。
 */
export function androidUiTree(out: string, natural: Size): UiTree {
  const head = /<hierarchy\b[^>]*>/.exec(out);
  if (!head) {
    if (/could not get idle state/i.test(out)) throw new Error("界面一直在动（动画、视频），读不到元素：等它停下来再试，或者改用 screenshot");
    throw new Error(`读不到界面元素：${out.trim().slice(0, 200) || "设备没有输出"}`);
  }
  const turned = Number(/\brotation="(\d)"/.exec(head[0])?.[1] ?? 0) % 2 === 1;
  const nodes: UiNode[] = [];
  const open: number[] = [];
  for (const m of out.matchAll(/<node\b((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|<\/node>/g)) {
    if (m[1] === undefined) {
      open.pop();
      continue;
    }
    const a: Record<string, string> = {};
    for (const [, k, v] of m[1].matchAll(/([\w:-]+)="([^"]*)"/g)) a[k] = unescapeXml(v);
    const b = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(a.bounds ?? "");
    nodes.push({
      type: (a.class ?? "").split(".").pop() ?? "",
      text: a.text ?? "",
      desc: a["content-desc"] ?? "",
      value: "",
      id: a["resource-id"] ?? "",
      bounds: b ? [Number(b[1]), Number(b[2]), Number(b[3]), Number(b[4])] : [0, 0, 0, 0],
      clickable: a.clickable === "true",
      enabled: a.enabled !== "false",
      parent: open.at(-1) ?? -1,
    });
    if (!m[2]) open.push(nodes.length - 1);
  }
  return { width: turned ? natural.height : natural.width, height: turned ? natural.width : natural.height, nodes };
}

/** simhelper tree 模式的输出。frame 是 [x, y, 宽，高]，单位是点，方向同界面；scale 是一个点几个像素。 */
export type IosAxDump = {
  scale: number;
  nodes: Array<{ role: string; label?: string; value?: string; id?: string; frame: [number, number, number, number]; enabled: boolean; parent: number }>;
};

/** iOS 上按类型算能不能点：每个元素都报告自己能「按下」，分不出来（2026-12-29 iOS 18.3、27.0 实测）。 */
const IOS_CLICKABLE: readonly string[] = [
  "Button", "Link", "TextField", "TextArea", "CheckBox", "RadioButton", "Slider", "PopUpButton", "MenuButton", "MenuItem", "ComboBox", "Incrementor", "Cell", "DisclosureTriangle",
];

/** iOS 的元素 → 同样的列表。screen 是按界面方向看的屏幕像素（同截图）。最上面的应用元素只留作根，它的名字不算界面上的文字。 */
export function iosUiTree(dump: IosAxDump, screen: Size): UiTree {
  const s = dump.scale;
  const nodes = dump.nodes.map((n): UiNode => {
    const type = n.role.replace(/^AX/, "");
    const [x, y, w, h] = n.frame;
    const text = type === "Application" ? "" : (n.label ?? "");
    return {
      type,
      text,
      desc: "",
      value: n.value !== undefined && n.value !== text ? n.value : "",
      id: n.id ?? "",
      bounds: [Math.round(x * s), Math.round(y * s), Math.round((x + w) * s), Math.round((y + h) * s)],
      clickable: IOS_CLICKABLE.includes(type),
      enabled: n.enabled,
      parent: n.parent,
    };
  });
  return { ...screen, nodes };
}

const clip = (t: UiTree, [l, top, r, b]: Bounds): Bounds | null => {
  const c: Bounds = [Math.max(0, l), Math.max(0, top), Math.min(t.width, r), Math.min(t.height, b)];
  return c[2] > c[0] && c[3] > c[1] ? c : null;
};

/**
 * 要列出来的元素：在屏幕里，并且有文字、能点，或者是带 id 的最末一层。
 * 只起包裹作用的布局（没有文字、不能点、里面还有元素）不列，按 id 找的时候仍然找得到（uiFind）。
 */
export function uiList(t: UiTree): UiHit[] {
  const parents = new Set(t.nodes.map((n) => n.parent));
  return t.nodes.flatMap((node, i) => {
    const bounds = clip(t, node.bounds);
    return bounds && (node.text || node.desc || node.value || node.clickable || (node.id && !parents.has(i))) ? [{ node, bounds }] : [];
  });
}

/** 去掉里面还套着另一个命中元素的那些：按钮和它里面的文字同名时是同一个目标，留最里面的。 */
function innermost(t: UiTree, idx: number[]): number[] {
  const hit = new Set(idx);
  const outer = new Set<number>();
  for (const i of idx) for (let p = t.nodes[i].parent; p >= 0; p = t.nodes[p].parent) if (hit.has(p)) outer.add(p);
  return idx.filter((i) => !outer.has(i));
}

/**
 * 按文字、id 找屏幕里的元素，两个都给时都要符合。文字要和 text、desc、value 之一整个相等（前后空白不算）；
 * id 要整个相等，Android 也可以只给「:id/」后面那段。
 * hits 是找到的；一个都没有时 near 给出最多 10 个包含这段文字或 id 的，方便改用准确的写法。
 */
export function uiFind(t: UiTree, q: { text?: string; id?: string }): { hits: UiHit[]; near: UiHit[] } {
  const text = q.text?.trim();
  const fields = (n: UiNode) => [n.text, n.desc, n.value];
  const seen = t.nodes.flatMap((node, i) => {
    const bounds = clip(t, node.bounds);
    return bounds ? [{ i, node, bounds }] : [];
  });
  const pick = (ok: (n: UiNode) => boolean) => {
    const idx = innermost(t, seen.filter((x) => ok(x.node)).map((x) => x.i));
    return seen.filter((x) => idx.includes(x.i)).map(({ node, bounds }) => ({ node, bounds }));
  };
  const hits = pick((n) =>
    (q.id === undefined || n.id === q.id || n.id.endsWith(`:id/${q.id}`)) && (text === undefined || fields(n).some((v) => v.trim() === text)));
  if (hits.length) return { hits, near: [] };
  const lower = text?.toLowerCase();
  const idLower = q.id?.toLowerCase();
  const near = pick((n) =>
    (lower !== undefined && lower !== "" && fields(n).some((v) => v.toLowerCase().includes(lower))) || (idLower !== undefined && idLower !== "" && n.id.toLowerCase().includes(idLower)));
  return { hits, near: near.slice(0, 10) };
}
