import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { codecFromSps, createRestartLimiter, createVideoPipe, withoutReorder } from "../../host/src/video.ts";
import type { VideoHeader } from "../protocol.ts";

// 原型在 SM-G9910 上解出来的 codec 是 avc1.64002a：SPS 的 profile 0x64、constraint 0x00、level 0x2a
const SPS = new Uint8Array([0, 0, 0, 1, 0x67, 0x64, 0x00, 0x2a, 0xac, 0, 0, 0, 1, 0x68, 0xee]);
const SPS_LANDSCAPE = new Uint8Array([0, 0, 0, 1, 0x67, 0x42, 0x00, 0x1f, 0, 0, 0, 1, 0x68, 0xce]);

test("codecFromSps：从原型抓到的 SPS 得到 avc1.64002a", () => {
  assert.equal(codecFromSps(SPS), "avc1.64002a");
});

test("codecFromSps：找不到 SPS 时用 avc1.42001f", () => {
  assert.equal(codecFromSps(new Uint8Array([0, 0, 0, 1, 0x65, 1])), "avc1.42001f");
});

const h = (seq: number, kind: "config" | "key" | "delta"): VideoHeader => ({ seq, config: kind === "config", key: kind === "key", width: 864, height: 1920 });

function fakeDecoders(queue = 0) {
  const made: Array<{ codec: string; decoded: Array<[boolean, number[]]>; closed: boolean }> = [];
  const pipe = createVideoPipe({
    makeDecoder(codec) {
      const d = { codec, decoded: [] as Array<[boolean, number[]]>, closed: false };
      made.push(d);
      return { decode: (key, data) => void d.decoded.push([key, [...data]]), close: () => void (d.closed = true), queueSize: () => queue };
    },
  });
  return { pipe, made };
}

test("createVideoPipe：配置包新建解码器，关键帧前拼上 SPS/PPS", () => {
  const { pipe, made } = fakeDecoders();
  pipe.push(h(0, "config"), SPS);
  pipe.push(h(1, "key"), new Uint8Array([0, 0, 0, 1, 0x65]));
  pipe.push(h(2, "delta"), new Uint8Array([0, 0, 0, 1, 0x41]));
  assert.equal(made.length, 1);
  assert.equal(made[0].codec, "avc1.64002a");
  assert.deepEqual(made[0].decoded, [[true, [...SPS, 0, 0, 0, 1, 0x65]], [false, [0, 0, 0, 1, 0x41]]]);
});

test("createVideoPipe：没等到关键帧时丢 P 帧", () => {
  const { pipe, made } = fakeDecoders();
  pipe.push(h(0, "delta"), new Uint8Array([9]));
  pipe.push(h(1, "config"), SPS);
  pipe.push(h(2, "delta"), new Uint8Array([9]));
  assert.deepEqual(made[0].decoded, []);
});

test("createVideoPipe：解码队列超过 8 时丢 P 帧，不丢关键帧", () => {
  const { pipe, made } = fakeDecoders(9);
  pipe.push(h(0, "config"), SPS);
  pipe.push(h(1, "key"), new Uint8Array([0x65]));
  pipe.push(h(2, "delta"), new Uint8Array([0x41]));
  assert.deepEqual(made[0].decoded.map((d) => d[0]), [true]);
});

test("createVideoPipe：新的配置包（转屏）关掉旧解码器、按新 codec 重建，并重新等关键帧", () => {
  const { pipe, made } = fakeDecoders();
  pipe.push(h(0, "config"), SPS);
  pipe.push(h(1, "key"), new Uint8Array([0x65]));
  pipe.push(h(2, "config"), SPS_LANDSCAPE);
  pipe.push(h(3, "delta"), new Uint8Array([0x41]));
  assert.equal(made.length, 2);
  assert.equal(made[0].closed, true);
  assert.equal(made[1].codec, "avc1.42001f");
  assert.deepEqual(made[1].decoded, []);
});

test("createVideoPipe：close 关掉解码器", () => {
  const { pipe, made } = fakeDecoders();
  pipe.push(h(0, "config"), SPS);
  pipe.close();
  assert.equal(made[0].closed, true);
});

test("createVideoPipe：队列超限丢过 P 帧后，队列回落也要等到关键帧才继续（否则花屏）", () => {
  let queue = 0;
  const made: Array<Array<[boolean, number[]]>> = [];
  const pipe = createVideoPipe({
    makeDecoder() {
      const d: Array<[boolean, number[]]> = [];
      made.push(d);
      return { decode: (key, data) => void d.push([key, [...data]]), close: () => {}, queueSize: () => queue };
    },
  });
  pipe.push(h(0, "config"), SPS);
  pipe.push(h(1, "key"), new Uint8Array([0x65]));
  queue = 9;
  pipe.push(h(2, "delta"), new Uint8Array([0x41]));
  queue = 0;
  pipe.push(h(3, "delta"), new Uint8Array([0x42]));
  pipe.push(h(4, "key"), new Uint8Array([0x66]));
  assert.deepEqual(made[0].map((x) => x[0]), [true, true]);
});

test("createVideoPipe：解码器出错后丢掉它、请求重来；新配置包到之前不再喂包", () => {
  const errs: Array<() => void> = [];
  const made: Array<{ decoded: number; closed: boolean }> = [];
  let restarts = 0;
  const pipe = createVideoPipe({
    makeDecoder(_codec, onError) {
      const d = { decoded: 0, closed: false };
      made.push(d);
      errs.push(onError);
      return { decode: () => void d.decoded++, close: () => void (d.closed = true), queueSize: () => 0 };
    },
    requestRestart: () => void restarts++,
  });
  pipe.push(h(0, "config"), SPS);
  pipe.push(h(1, "key"), new Uint8Array([0x65]));
  errs[0]();
  assert.equal(restarts, 1);
  assert.equal(made[0].closed, true);
  pipe.push(h(2, "key"), new Uint8Array([0x65]));
  assert.equal(made[0].decoded, 1);
  pipe.push(h(3, "config"), SPS);
  pipe.push(h(4, "key"), new Uint8Array([0x65]));
  assert.equal(made.length, 2);
  assert.equal(made[1].decoded, 1);
});

test("createVideoPipe：积压丢帧后请求重来，直到等来关键帧；刚接上等第一个关键帧时不请求", () => {
  let queue = 0;
  let restarts = 0;
  const pipe = createVideoPipe({
    makeDecoder: () => ({ decode: () => {}, close: () => {}, queueSize: () => queue }),
    requestRestart: () => void restarts++,
  });
  const delta = new Uint8Array([0x41]);
  pipe.push(h(0, "config"), SPS);
  pipe.push(h(1, "delta"), delta);
  assert.equal(restarts, 0);
  pipe.push(h(2, "key"), new Uint8Array([0x65]));
  queue = 9;
  pipe.push(h(3, "delta"), delta);
  assert.equal(restarts, 1);
  // 页面在后台时调用方不发
  pipe.push(h(4, "delta"), delta);
  assert.equal(restarts, 2);
  queue = 0;
  pipe.push(h(5, "config"), SPS);
  pipe.push(h(6, "delta"), delta);
  pipe.push(h(7, "key"), new Uint8Array([0x65]));
  pipe.push(h(8, "delta"), delta);
  assert.equal(restarts, 2);
});

test("createRestartLimiter：窗口内再来的请求不丢，合并成一次在窗口结束时补发", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let t = 10_000;
    let sent = 0;
    const restart = createRestartLimiter({ gapMs: 2000, send: () => void sent++, now: () => t });
    restart();
    assert.equal(sent, 1);
    t += 500;
    restart();
    restart();
    assert.equal(sent, 1);
    // 之后画面停了、不再有帧来触发请求：到点也要发出去
    t += 1499;
    mock.timers.tick(1499);
    assert.equal(sent, 1);
    t += 1;
    mock.timers.tick(1);
    assert.equal(sent, 2);
    // 过了窗口的马上发
    t += 2000;
    restart();
    assert.equal(sent, 3);
  } finally {
    mock.timers.reset();
  }
});

const bytes = (hex: string) => new Uint8Array(Buffer.from(hex, "hex"));
// iPhone 18 Pro（iOS 27.0）模拟器的配置包：SPS 不带 VUI
const SIM_CONFIG = "0000000127640032ac56804c0149e6a40000000128ee3cb0";

test("withoutReorder：没有 VUI 的 SPS 补上不用重排的声明，PPS 不动；再过一遍不变", () => {
  const out = withoutReorder(bytes(SIM_CONFIG));
  assert.equal(Buffer.from(out).toString("hex"), "0000000127640032ac56804c0149e6a8078442350000000128ee3cb0");
  assert.deepEqual(withoutReorder(out), out);
});

test("withoutReorder：3 字节起始码、没有 PPS 也认", () => {
  const out = Buffer.from(withoutReorder(bytes("00000127640032ac56804c0149e6a4"))).toString("hex");
  assert.ok("0000000127640032ac56804c0149e6a8078442350000000128ee3cb0".startsWith(`00${out}`));
});

test("withoutReorder：截断的 SPS、没有 SPS 的包原样返回", () => {
  for (const c of [SPS, SPS_LANDSCAPE, bytes("0000000127640032ac56"), bytes("0000000128ee3cb0"), new Uint8Array(0)]) assert.equal(withoutReorder(c), c);
});

test("createVideoPipe：关键帧前拼的是补过声明的配置包", () => {
  const { pipe, made } = fakeDecoders();
  pipe.push(h(0, "config"), bytes(SIM_CONFIG));
  pipe.push(h(1, "key"), new Uint8Array([0x65]));
  assert.equal(made[0].codec, "avc1.640032");
  assert.deepEqual(made[0].decoded, [[true, [...withoutReorder(bytes(SIM_CONFIG)), 0x65]]]);
});
