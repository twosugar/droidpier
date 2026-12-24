import { test } from "node:test";
import assert from "node:assert/strict";
import { cachedSession } from "../src/session-cache.ts";
import type { EmulatorSession } from "../src/emulator.ts";

function fake(name: string) {
  const cbs: Array<() => void> = [];
  const s = {
    name,
    closed: false,
    device: { width: 1, height: 1 },
    serial: 5554,
    id: "emulator-5554",
    kind: "emulator",
    frames: () => () => {},
    touch: async () => {},
    key: async () => {},
    text: async () => {},
    onClosed: (cb: () => void) => void cbs.push(cb),
    close() {
      this.closed = true;
    },
    fireClosed: () => cbs.forEach((cb) => cb()),
  };
  return s as typeof s & EmulatorSession;
}

test("use 切到指定 AVD：替换缓存并关闭旧会话；旧会话之后退出不影响新缓存", async () => {
  const a = fake("A");
  const b = fake("B");
  const calls: Array<string | undefined> = [];
  const get = cachedSession(async (name) => (calls.push(name), name === "B" ? b : a));
  assert.equal(await get(), a);
  assert.equal(await get.use("B"), b);
  assert.equal(a.closed, true);
  a.fireClosed();
  assert.equal(await get(), b);
  assert.deepEqual(calls, [undefined, "B"]);
});

test("use 一台找不到的 AVD 返回 null，缓存不变", async () => {
  const a = fake("A");
  const get = cachedSession(async (name) => (name ? null : a));
  await get();
  assert.equal(await get.use("X"), null);
  assert.equal(await get(), a);
  assert.equal(a.closed, false);
});

test("两个并发 use：只留一个活会话，被替换的那个被 close", async () => {
  const a = fake("A");
  const made: Array<ReturnType<typeof fake>> = [];
  let open!: () => void;
  // 两次发现在同一时刻完成，最容易读到同一个旧会话
  const gate = new Promise<void>((r) => (open = r));
  const get = cachedSession(async (name) => {
    if (!name) return a;
    await gate;
    const s = fake(name);
    made.push(s);
    return s;
  });
  await get();
  const both = Promise.all([get.use("B"), get.use("C")]);
  setTimeout(open, 10);
  const [s1, s2] = await both;
  const cached = await get();
  assert.equal(cached, s2);
  assert.equal(a.closed, true);
  assert.equal(made.length, 2);
  assert.equal(s1!.closed, true);
  assert.equal(s2!.closed, false);
});

/** 按名字各开一个会话，记下开了几次。 */
function pool() {
  const opened: Array<ReturnType<typeof fake>> = [];
  const get = cachedSession(async (name) => {
    const s = fake(name ?? "A");
    Object.assign(s, { id: name ?? "A", kind: "phone" });
    opened.push(s);
    return s;
  });
  return { opened, get };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test("view：同一台只开一个会话，最后一个用的人走了才关；重复 release 只算一次", async () => {
  const { opened, get } = pool();
  const [v1, v2] = await Promise.all([get.view("B"), get.view("B")]);
  assert.equal(opened.length, 1);
  assert.equal(v1!.session, v2!.session);
  v1!.release();
  v1!.release();
  await settle();
  assert.equal(opened[0].closed, false);
  v2!.release();
  await settle();
  assert.equal(opened[0].closed, true);
});

test("view 当前设备：共用缓存的会话，放掉时不关；当前设备换走时格子还在用也不关", async () => {
  const { opened, get } = pool();
  const a = await get();
  const v = await get.view("A");
  assert.equal(v!.session, a);
  v!.release();
  await settle();
  assert.equal(opened[0].closed, false);
  const again = await get.view("A");
  await get.use("B");
  assert.equal(opened[0].closed, false);
  again!.release();
  await settle();
  assert.equal(opened[0].closed, true);
  assert.equal(opened[1].closed, false);
});

test("use 切到格子里正看着的设备：用同一个会话，格子关了也不断", async () => {
  const { opened, get } = pool();
  await get();
  const v = await get.view("B");
  assert.equal(await get.use("B"), v!.session);
  assert.equal(opened.length, 2);
  v!.release();
  await settle();
  assert.equal(opened[1].closed, false);
});

test("view 的会话自己退出后，再 view 重新开", async () => {
  const { opened, get } = pool();
  const v = await get.view("B");
  opened[0].fireClosed();
  v!.release();
  assert.notEqual((await get.view("B"))!.session, v!.session);
  assert.equal(opened.length, 2);
});
