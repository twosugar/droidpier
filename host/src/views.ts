// 分屏：页面上同时有几个设备画面，每个画面一个实例（host/src/main.ts 的 createView：自己的网关连接、画布、输入）。
// 第一个是跟着网关当前设备走的（primary），设备列表、安装、更新这些全局的事只由它收；别的各固定看一台。
// 页面的工具栏、H5 控制台、日志只对着选中的那个（active）：设备事件只放行它的，设备操作只交给它。
import type { DeviceCaps, DeviceScreen, Rotation } from "../../shared/protocol.ts";

/** 页面画一格要的信息。key 是这个实例的编号，画面放进 testID 为 screen-<key> 的占位 View；view 是固定看的设备，primary 为 null。 */
export type ViewInfo = {
  key: string;
  view: string | null;
  state: string;
  deviceId: string;
  kind: "emulator" | "phone";
  caps: DeviceCaps | null;
  device: DeviceScreen;
  rotation: Rotation;
  painted: boolean;
  /** 网关支持分屏。页面只看 primary 的：别的画面刚建好、还没连上时不知道。 */
  split: boolean;
};

export type View = {
  call(name: string, args: unknown): unknown;
  info(): Omit<ViewInfo, "key" | "view">;
  /** 画面放进这个占位元素；null 是现在没地方放。 */
  mount(slot: Element | null): void;
  /** 页面不显示它时网关停推画面。 */
  setShown(on: boolean): void;
  /** 选中了（把自己的状态整个发一遍）、不再选中（松开按着的键，停掉日志）。 */
  setActive(on: boolean): void;
  dispose(): void;
};

/** 只跟一台设备有关的事件：只有选中的那个画面的才给页面。 */
const DEVICE_EVENTS = new Set(["emu.status", "emu.orientation", "emu.stats", "emu.keyboard", "emu.inspectMode", "emu.logcat", "emu.drag", "emu.uploads", "emu.adbStuck"]);
/** 哪个画面发的都给页面。 */
const ANY_EVENTS = new Set(["emu.notice", "emu.clip"]);
/** 交给选中的画面做的操作；别的都是全局的，交给 primary。 */
const DEVICE_CALLS = new Set([
  "emu.key", "emu.rotate", "emu.hinge", "emu.screenshot", "emu.reboot", "emu.stop", "emu.webviews", "emu.proxyCheck", "emu.proxyClear",
  "emu.inspect", "emu.indicatePage", "emu.devtoolsReload", "emu.devtoolsClose", "emu.navigate", "emu.nshApps", "emu.nshOpen",
  "emu.logcatOpen", "emu.logcatFilter", "emu.logcatClose", "emu.logcatApps", "emu.pickFiles", "emu.releaseFocus", "emu.uploadsClear",
]);

type Emit = (name: string, payload: unknown) => void;
type Slot = { key: string; view: string | null; v: View | null };

export function createViews(o: {
  /** 建一个画面；emit 发事件，activate 在用户点它、往它上面拖文件时调用。 */
  make(view: string | null, emit: Emit, activate: () => void): View;
  hostEvent: Emit;
  /** 找占位元素（testID）。 */
  find(testId: string): Element | null;
}) {
  const primary: Slot = { key: "0", view: null, v: null };
  let active = primary;
  let nextKey = 1;
  let pushed = "";
  let primaryDevice = "";
  let primaryShown = true;
  const slots: Slot[] = [primary];

  const list = (): ViewInfo[] => slots.flatMap((s) => (s.v ? [{ key: s.key, view: s.view, ...s.v.info() }] : []));
  const snapshot = () => ({ list: list(), active: active.key });
  const push = () => {
    const now = snapshot();
    const text = JSON.stringify(now);
    if (text === pushed) return;
    pushed = text;
    o.hostEvent("emu.views", now);
  };
  // 单屏时占位只有一个 screen，放选中的那个；分屏时每格一个 screen-<key>
  const mount = () => {
    const single = o.find("screen");
    for (const s of slots) s.v?.mount(o.find(`screen-${s.key}`) ?? (s === active ? single : null));
  };
  const add = (view: string) => {
    const s: Slot = { key: String(nextKey++), view, v: null };
    slots.push(s);
    s.v = o.make(view, (name, payload) => emit(s, name, payload), () => setActive(s));
  };
  const emit = (s: Slot, name: string, payload: unknown) => {
    if (ANY_EVENTS.has(name) || (DEVICE_EVENTS.has(name) ? s === active : s === primary)) o.hostEvent(name, payload);
    if (name !== "emu.status" && name !== "emu.orientation") return;
    // 当前设备换了（在侧栏启动了一台）：选中它
    const id = s === primary ? s.v?.info().deviceId : undefined;
    if (id && id !== primaryDevice) {
      const first = primaryDevice === "";
      primaryDevice = id;
      if (!first && primaryShown) setActive(s);
    }
    push();
  };
  const setActive = (s: Slot) => {
    if (s === active) return;
    active.v?.setActive(false);
    active = s;
    s.v?.setActive(true);
    mount();
    push();
  };

  /** 除了 primary 还显示哪些设备；showPrimary 为假时 primary 不显示（连接留着，收设备列表）。 */
  const show = (names: string[], showPrimary: boolean) => {
    const gone = slots.filter((s) => s !== primary && !names.includes(s.view!));
    for (const n of new Set(names)) if (!slots.some((s) => s.view === n)) add(n);
    primaryShown = showPrimary || names.length === 0;
    primary.v!.setShown(primaryShown);
    if (gone.includes(active) || (active === primary && !primaryShown)) {
      setActive(primaryShown ? primary : slots.find((s) => s !== primary && !gone.includes(s))!);
    }
    for (const s of gone) {
      slots.splice(slots.indexOf(s), 1);
      s.v!.dispose();
    }
    mount();
    push();
  };
  // 建实例时就会同步发事件，所以先放进来、再建
  primary.v = o.make(null, (name, payload) => emit(primary, name, payload), () => setActive(primary));

  return {
    mount,
    active: () => active.v!,
    primary: () => primary.v!,
    call(name: string, args: unknown): unknown {
      if (name === "emu.views") {
        const a = args as { names?: unknown; primary?: unknown } | undefined;
        if (a?.names !== undefined) {
          if (!Array.isArray(a.names) || !a.names.every((n) => typeof n === "string") || typeof a.primary !== "boolean") throw new Error("emu.views requires names and primary");
          show(a.names as string[], a.primary);
        }
        return snapshot();
      }
      if (name === "emu.activate") {
        const s = slots.find((x) => x.key === (args as { key?: unknown } | undefined)?.key);
        if (s) setActive(s);
        return { ok: s !== undefined };
      }
      if (name === "emu.status") {
        // 设备的部分是选中那台的，设备列表、安装这些是全局的
        const { avds, phones, mumu, iosSims, aiSessions, mumuAppClosed, boots, env, installs, license, gateway } = primary.v!.call(name, args) as Record<string, unknown>;
        return { ...(active.v!.call(name, args) as object), avds, phones, mumu, iosSims, aiSessions, mumuAppClosed, boots, env, installs, license, gateway };
      }
      return (DEVICE_CALLS.has(name) ? active : primary).v!.call(name, args);
    },
  };
}
