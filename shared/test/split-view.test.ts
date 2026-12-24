import { test } from "node:test";
import assert from "node:assert/strict";
import { gridLayout, nextOrder, revealView, visibleViews } from "../../ui/split-view.ts";

test("nextOrder：已有的不动位置，新的排后面，停了的去掉；当前设备第一次出现时排最前", () => {
  assert.deepEqual(nextOrder([], ["a", "b", "c"], "b"), ["b", "a", "c"]);
  assert.deepEqual(nextOrder(["b", "a", "c"], ["a", "c", "b", "d"], "a"), ["b", "a", "c", "d"]);
  assert.deepEqual(nextOrder(["b", "a"], ["a"]), ["a"]);
  const same = ["a", "b"];
  assert.equal(nextOrder(same, ["b", "a"]), same);
});

test("visibleViews：关掉的不显示，最多 4 台，空出来的由后面的补上", () => {
  assert.deepEqual(visibleViews(["a", "b", "c", "d", "e"], []), ["a", "b", "c", "d"]);
  assert.deepEqual(visibleViews(["a", "b", "c", "d", "e"], ["b"]), ["a", "c", "d", "e"]);
});

test("revealView：打开关掉的；满了换掉最后一格，别的不动", () => {
  const closed = revealView(["a", "b"], ["b"], "b");
  assert.deepEqual(visibleViews(closed.order, closed.closed), ["a", "b"]);
  const full = revealView(["a", "b", "c", "d", "e", "f"], [], "f");
  assert.deepEqual(visibleViews(full.order, full.closed), ["a", "b", "c", "f"]);
  const back = revealView(["a", "b", "c", "d", "e"], ["a"], "a");
  assert.deepEqual(visibleViews(back.order, back.closed), ["a", "b", "c", "d"]);
});

const phone = { device: { width: 1000, height: 2000 }, rotation: 0 as const };
test("gridLayout：竖屏手机在宽窗口里排一行，窄高的窗口里换行，横屏的上下叠", () => {
  assert.equal(gridLayout({ width: 1200, height: 700 }, [phone, phone, phone], 10, 30).cols, 3);
  assert.equal(gridLayout({ width: 500, height: 1000 }, [phone, phone, phone, phone], 10, 30).cols, 2);
  const land = { ...phone, rotation: 90 as const };
  assert.equal(gridLayout({ width: 600, height: 600 }, [land, land], 10, 30).cols, 1);
});

test("gridLayout：格子加上间距不超出区域", () => {
  const area = { width: 701, height: 903 };
  const { cols, cell } = gridLayout(area, [phone, phone, phone, phone], 12, 30);
  const rows = Math.ceil(4 / cols);
  assert.ok(cols * cell.width + (cols - 1) * 12 <= area.width);
  assert.ok(rows * cell.height + (rows - 1) * 12 <= area.height);
});
