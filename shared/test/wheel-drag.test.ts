import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createWheelDrag } from "../../host/src/wheel-drag.ts";
import type { ClientMsg, Rotation } from "../protocol.ts";

type Touch = Extract<ClientMsg, { t: "touch" }>;

function setup(t: TestContext, rotation: Rotation = 0, device = { width: 1000, height: 2000 }) {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const sent: Touch[] = [];
  const drag = createWheelDrag((m) => void sent.push(m as Touch), () => ({ device, rotation }));
  return { drag, sent, tick: (ms: number) => t.mock.timers.tick(ms) };
}

/** 按着手指走过的位移之和（换手时抬起到再按下之间不算）。 */
function dragged(sent: Touch[], axis: "x" | "y"): number {
  let sum = 0;
  for (let i = 1; i < sent.length; i++) if (sent[i - 1].down) sum += sent[i][axis] - sent[i - 1][axis];
  return sum;
}

/** 每次按下到抬起之间离起点最远的距离。 */
function reaches(sent: Touch[], axis: "x" | "y"): number[] {
  const out: number[] = [];
  let start: number | null = null;
  let far = 0;
  for (const m of sent) {
    if (start === null) { start = m[axis]; far = 0; }
    far = Math.max(far, Math.abs(m[axis] - start));
    if (!m.down) { out.push(far); start = null; }
  }
  return out;
}

test("滚轮还在滚时手指就跟着动，不等停下来", (t) => {
  const { drag, sent, tick } = setup(t);
  for (let i = 0; i < 20; i++) {
    drag.wheel(10, { x: 500, y: 1500 });
    tick(16);
  }
  assert.deepEqual(sent[0], { t: "touch", x: 500, y: 1500, down: true });
  assert.ok(sent.every((m) => m.down), "滚动途中不抬起");
  assert.ok(dragged(sent, "y") <= -500, `已经跟着走了 ${dragged(sent, "y")}`);
});

test("鼠标滚轮一格：往上滑 300 像素，停住一会儿再抬起，之后不再发", (t) => {
  const { drag, sent, tick } = setup(t);
  drag.wheel(100, { x: 500, y: 1500 });
  tick(100);
  assert.equal(sent.at(-1)!.down, true, "刚走完还按着，免得带出惯性");
  tick(200);
  assert.deepEqual(sent.at(-1), { t: "touch", x: 500, y: 1200, down: false });
  const n = sent.length;
  tick(1000);
  assert.equal(sent.length, n);
});

test("往上滚时手指往下滑", (t) => {
  const { drag, sent, tick } = setup(t);
  drag.wheel(-100, { x: 500, y: 500 });
  tick(400);
  assert.equal(dragged(sent, "y"), 300);
});

test("滚得很少不按下，攒够了才按；抬起前走过的距离总超过点按的判定范围", (t) => {
  const { drag, sent, tick } = setup(t);
  drag.wheel(5, { x: 500, y: 1500 });
  tick(400);
  assert.deepEqual(sent, []);
  drag.wheel(9, { x: 500, y: 1500 });
  tick(400);
  assert.equal(dragged(sent, "y"), -42);
  assert.ok(reaches(sent, "y").every((d) => d >= 40));
});

test("滑到头就抬起换手接着滑，总位移不丢，手指不进屏幕两头", (t) => {
  const { drag, sent, tick } = setup(t);
  drag.wheel(1000, { x: 500, y: 1500 });
  tick(2000);
  assert.ok(sent.filter((m) => !m.down).length > 1, "换过手");
  assert.ok(3000 + dragged(sent, "y") < 40, `走了 ${dragged(sent, "y")}`);
  assert.ok(sent.every((m) => m.y >= 100 && m.y <= 1899));
  assert.ok(reaches(sent, "y").every((d) => d >= 40), "没有一次会变成点按");
  assert.equal(sent.at(-1)!.down, false);
});

test("鼠标在屏幕两头也滑得动，起点让出空间", (t) => {
  const { drag, sent, tick } = setup(t);
  drag.wheel(100, { x: 500, y: 0 });
  tick(400);
  assert.equal(dragged(sent, "y"), -300);
  sent.length = 0;
  drag.wheel(-100, { x: 500, y: 1999 });
  tick(400);
  assert.equal(dragged(sent, "y"), 300);
  assert.ok(sent.every((m) => m.y >= 100 && m.y <= 1899));
});

test("转屏后沿屏幕的上下方向滑", (t) => {
  for (const [rotation, axis, want] of [[90, "x", -300], [180, "y", 300], [270, "x", 300]] as const) {
    t.mock.timers.reset();
    const { drag, sent, tick } = setup(t, rotation);
    drag.wheel(100, { x: 500, y: 1000 });
    tick(400);
    assert.equal(dragged(sent, axis), want, `rotation=${rotation}`);
    assert.equal(dragged(sent, axis === "x" ? "y" : "x"), 0, `rotation=${rotation} 另一个轴不动`);
  }
});

test("cancel：原地抬起，没走完的不再走；没按下时什么也不发", (t) => {
  const { drag, sent, tick } = setup(t);
  drag.cancel();
  assert.deepEqual(sent, []);
  drag.wheel(100, { x: 500, y: 1500 });
  tick(16);
  const last = sent.at(-1)!;
  drag.cancel();
  assert.deepEqual(sent.at(-1), { ...last, down: false });
  const n = sent.length;
  tick(1000);
  assert.equal(sent.length, n);
});
