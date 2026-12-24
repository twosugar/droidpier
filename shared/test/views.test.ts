import { test } from "node:test";
import assert from "node:assert/strict";
import { createViews, type View } from "../../host/src/views.ts";

type Fake = { view: string | null; emit(name: string, payload: unknown): void; activate(): void; log: string[]; deviceId: string };

function setup() {
  const made: Fake[] = [];
  const events: Array<[string, unknown]> = [];
  const mounts = new Map<Fake, unknown>();
  const page = new Set<string>(["screen"]);
  const views = createViews({
    make(view, emit, activate) {
      const f: Fake = { view, emit, activate, log: [], deviceId: view ?? "" };
      made.push(f);
      const v: View = {
        call: (name) => (f.log.push(name), name === "emu.status" ? { deviceId: f.deviceId, avds: [f.view ?? "primary"] } : f.view),
        info: () => ({ state: "connected", deviceId: f.deviceId, kind: "phone", caps: null, device: { width: 1, height: 2 }, rotation: 0, painted: true, split: true }),
        mount: (slot) => void mounts.set(f, slot),
        setShown: (on) => void f.log.push(on ? "shown" : "hidden"),
        setActive: (on) => void f.log.push(on ? "active" : "inactive"),
        dispose: () => void f.log.push("dispose"),
      };
      // 建的时候就同步发事件，和真的一样
      emit("emu.status", {});
      return v;
    },
    hostEvent: (name, payload) => void events.push([name, payload]),
    find: (id) => (page.has(id) ? (id as unknown as Element) : null),
  });
  const names = () => events.splice(0).map(([n]) => n).filter((n) => n !== "emu.views");
  return { views, made, events, mounts, page, names };
}

test("设备事件只放行选中的画面，全局事件只放行 primary，通知谁发的都给", () => {
  const { views, made, names } = setup();
  views.call("emu.views", { names: ["b"], primary: true });
  names();
  made[1].emit("emu.stats", {});
  made[1].emit("emu.avds", {});
  assert.deepEqual(names(), []);
  made[1].emit("emu.notice", {});
  made[0].emit("emu.stats", {});
  made[0].emit("emu.avds", {});
  assert.deepEqual(names(), ["emu.notice", "emu.stats", "emu.avds"]);
  made[1].activate();
  names();
  made[0].emit("emu.stats", {});
  made[0].emit("emu.avds", {});
  made[1].emit("emu.stats", {});
  assert.deepEqual(names(), ["emu.avds", "emu.stats"]);
});

test("设备操作交给选中的画面，全局操作交给 primary；emu.status 两边拼起来", () => {
  const { views, made } = setup();
  views.call("emu.views", { names: ["b"], primary: true });
  made[1].activate();
  assert.equal(views.call("emu.key", { key: "GoHome" }), "b");
  assert.equal(views.call("emu.start", { name: "x" }), null);
  const s = views.call("emu.status", {}) as { deviceId: string; avds: string[] };
  assert.equal(s.deviceId, "b");
  assert.deepEqual(s.avds, ["primary"]);
});

test("关掉选中的那个：选中转给还在的，关掉的 dispose；primary 不显示时不会被选中", () => {
  const { views, made } = setup();
  views.call("emu.views", { names: ["b", "c"], primary: true });
  made[1].activate();
  views.call("emu.views", { names: ["c"], primary: false });
  assert.ok(made[1].log.includes("dispose"));
  assert.ok(made[0].log.includes("hidden"));
  assert.equal(views.call("emu.key", {}), "c");
  // 同一台不重建
  assert.equal(made.length, 3);
  // 一台都不剩：回到 primary
  views.call("emu.views", { names: [], primary: false });
  assert.equal(views.call("emu.key", {}), null);
  assert.equal(made[0].log.at(-1), "emu.key");
});

test("当前设备换了（启动了一台）：选中 primary；第一次连上不算", () => {
  const { views, made } = setup();
  views.call("emu.views", { names: ["b"], primary: true });
  made[1].activate();
  made[0].deviceId = "emulator-5554";
  made[0].emit("emu.status", {});
  assert.equal(views.call("emu.key", {}), "b");
  made[0].deviceId = "emulator-5556";
  made[0].emit("emu.status", {});
  assert.equal(views.call("emu.key", {}), null);
});

test("占位：分屏时各进各的，单屏时选中的进 screen、别的不放", () => {
  const { views, made, mounts, page } = setup();
  views.call("emu.views", { names: ["b"], primary: true });
  assert.equal(mounts.get(made[0]), "screen");
  assert.equal(mounts.get(made[1]), null);
  page.delete("screen");
  page.add("screen-0").add("screen-1");
  views.mount();
  assert.equal(mounts.get(made[0]), "screen-0");
  assert.equal(mounts.get(made[1]), "screen-1");
});
