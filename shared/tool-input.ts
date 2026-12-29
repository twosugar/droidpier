// AI 工具共用的纯函数：页面注册的 WebMCP 工具（host/src/webmcp.ts）和网关的 MCP 工具（gateway/src/mcp-tools.ts）都用。
import { toDevice } from "./input-map.ts";
import type { LogLine } from "./logcat.ts";
import type { Rotation } from "./protocol.ts";

/** AI 能按的键：和页面左侧按键、键盘功能键用的是同一套名字。 */
export const TOOL_KEYS = [
  "GoBack", "GoHome", "AppSwitch", "Power", "AudioVolumeUp", "AudioVolumeDown",
  "Enter", "Backspace", "Delete", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
] as const;

/** 一次截图的尺寸和当时的方向：点击坐标按这张图算。 */
export type Shot = { width: number; height: number; rotation: Rotation };

/** 截图上的像素坐标 → 设备竖屏面板坐标；超出截图范围返回 null。 */
export function shotToDevice(p: { x: number; y: number }, shot: Shot, device: { width: number; height: number }) {
  if (!(p.x >= 0 && p.y >= 0 && p.x < shot.width && p.y < shot.height)) return null;
  return toDevice(p, { left: 0, top: 0, width: shot.width, height: shot.height }, device, shot.rotation);
}

/** 从 a 滑到 b：按下、中间若干步移动、抬起，步间隔合计约 durationMs。 */
export function swipeSteps(a: { x: number; y: number }, b: { x: number; y: number }, durationMs: number) {
  const n = Math.max(2, Math.min(60, Math.round(durationMs / 16)));
  const delayMs = durationMs / n;
  const pts = [{ ...a, down: true, delayMs: 0 }];
  for (let i = 1; i <= n; i++) {
    pts.push({ x: Math.round(a.x + (b.x - a.x) * (i / n)), y: Math.round(a.y + (b.y - a.y) * (i / n)), down: true, delayMs });
  }
  pts.push({ ...b, down: false, delayMs: 0 });
  return pts;
}

/** 交给 AI 的日志：单行上限和总量上限，免得一次塞满对方的上下文。 */
const LOG_LINE_MAX = 2000;
const LOG_TOTAL_MAX = 100_000;

/** 日志行转成「时间 pid 级别 tag: 内容」；超长的行截断，总量超了从最旧的丢。 */
export function formatLogLines(lines: LogLine[]): { lines: string[]; truncated: boolean } {
  const out: string[] = [];
  let total = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    let s = `${l.time} ${l.pid} ${l.level} ${l.tag}: ${l.msg}`;
    if (s.length > LOG_LINE_MAX) s = s.slice(0, LOG_LINE_MAX - 1) + "…";
    if (total + s.length > LOG_TOTAL_MAX) return { lines: out.reverse(), truncated: true };
    total += s.length;
    out.push(s);
  }
  return { lines: out.reverse(), truncated: false };
}

/** 截图交给 AI 前缩到这么大以内：再大的图 AI 客户端会自己缩一次，AI 给的点击坐标就和这张图对不上了。 */
const SHOT_MAX_EDGE = 1568;
const SHOT_MAX_PIXELS = 1_150_000;

/** 原图缩到上限以内后的尺寸（保持比例）；本来就不超的原样返回。 */
export function fitShot(width: number, height: number): { width: number; height: number } {
  const k = Math.min(1, SHOT_MAX_EDGE / Math.max(width, height), Math.sqrt(SHOT_MAX_PIXELS / (width * height)));
  return k === 1 ? { width, height } : { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
