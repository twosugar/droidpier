import { fitSize } from "../shared/screen.ts";
import type { Rotation } from "../shared/protocol.ts";

/** 分屏最多同时显示几台。 */
export const MAX_VIEWS = 4;

/** 正在运行、能显示画面的一台设备：name 是切换和分屏用的名字（AVD 名、adb 序列号、UDID），id 是网关报的 deviceId。 */
export type RunningDevice = { name: string; id: string; label: string };

/**
 * 分屏里设备的先后：还在运行的保持原来的位置，新出现的排在后面；first（当前设备）第一次出现时排最前。
 * 内容没变时返回原来的数组。
 */
export function nextOrder(order: string[], running: string[], first?: string): string[] {
  const kept = order.filter((n) => running.includes(n));
  const added = running.filter((n) => !kept.includes(n));
  const next = first !== undefined && added.includes(first) ? [first, ...kept, ...added.filter((n) => n !== first)] : [...kept, ...added];
  return next.length === order.length && next.every((n, i) => n === order[i]) ? order : next;
}

/** 现在显示哪几台：用户关掉的不显示，最多 MAX_VIEWS 台。 */
export const visibleViews = (order: string[], closed: string[]): string[] => order.filter((n) => !closed.includes(n)).slice(0, MAX_VIEWS);

/** 用户在侧栏点了一台没显示的：打开它；已经满了就换掉最后一格。 */
export function revealView(order: string[], closed: string[], name: string): { order: string[]; closed: string[] } {
  const open = closed.filter((n) => n !== name);
  const shown = visibleViews(order, open);
  if (shown.includes(name) || !order.includes(name)) return { order, closed: open };
  const rest = order.filter((n) => n !== name);
  rest.splice(rest.indexOf(shown[shown.length - 1]), 0, name);
  return { order: rest, closed: open };
}

type Size = { width: number; height: number };
export type GridItem = { device: Size; rotation: Rotation };

/**
 * 几格怎么排：试每一种列数，取最小的那个画面最大的一种；一样大时列多的（一行排开）。
 * 返回每格的大小，gap 是格子之间的距离，head 是每格标题行占的高度（算在格子里）。
 */
export function gridLayout(area: Size, items: GridItem[], gap: number, head: number): { cols: number; cell: Size } {
  let best = { cols: 1, cell: { width: 0, height: 0 }, score: -1 };
  for (let cols = 1; cols <= items.length; cols++) {
    const rows = Math.ceil(items.length / cols);
    const cell = { width: Math.floor((area.width - gap * (cols - 1)) / cols), height: Math.floor((area.height - gap * (rows - 1)) / rows) };
    const score = Math.min(...items.map((i) => {
      const s = fitSize({ width: cell.width, height: cell.height - head }, i.device, i.rotation);
      return s.width * s.height;
    }));
    if (score >= best.score) best = { cols, cell, score };
  }
  return { cols: best.cols, cell: best.cell };
}
