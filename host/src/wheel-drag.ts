// 不收滚轮事件的设备（caps.scroll 为 false：模拟器、iOS 模拟器）：把滚轮变成一根跟着滚轮实时移动的手指。
// 不能等滚轮停了再补一次滑动：触控板的惯性会连着发一两秒 wheel，这段时间画面一动不动，看起来就是卡住
import type { ClientMsg, Rotation } from "../../shared/protocol.ts";
import { SCREEN_UP } from "../../shared/input-map.ts";

/** 滚轮 1 CSS px → 手指在设备上移动的像素。 */
const SCALE = 3;
const TICK_MS = 16;
/** 攒够这么多设备像素才按下，按下后的第一步也走这么多：低于系统的滑动阈值就抬起会变成点按。 */
const MIN_DRAG_PX = 40;
/** 按下的位置在滑动方向上至少留出的距离，不够就往回挪，免得走两步就得换手。 */
const MIN_TRAVEL_PX = 300;
/** 手指不进屏幕两头各 5%：从那里起手是系统手势（iOS 底边上滑回主页、顶边下拉通知）。 */
const EDGE = 0.05;
/** 手指走完后再停这么多拍（约 130 ms）才抬起：滚轮一格一格转时不用每格都重新按下。 */
const IDLE_TICKS = 8;

type Point = { x: number; y: number };
type Finger = { along: number; cross: number; horizontal: boolean; lo: number; hi: number; sign: number; started: boolean };

export function createWheelDrag(
  send: (m: ClientMsg) => void,
  geom: () => { device: { width: number; height: number }; rotation: Rotation },
): { wheel(dy: number, at: Point): void; cancel(): void } {
  // 还没走完的手指位移，正数是朝屏幕上方
  let pending = 0;
  let at: Point = { x: 0, y: 0 };
  let finger: Finger | null = null;
  let idle = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  const touch = (f: Finger, down: boolean) =>
    send({ t: "touch", x: f.horizontal ? f.along : f.cross, y: f.horizontal ? f.cross : f.along, down });

  function press(): void {
    const { device, rotation } = geom();
    const up = SCREEN_UP[rotation];
    const horizontal = up.dx !== 0;
    const size = horizontal ? device.width : device.height;
    const lo = Math.round(size * EDGE);
    const hi = size - 1 - lo;
    const sign = up.dx + up.dy;
    const start = horizontal ? at.x : at.y;
    // 手指要往坐标小的一头走，起点就不能太靠近 lo；反过来同理
    const along = sign * pending < 0
      ? Math.min(hi, Math.max(start, lo + MIN_TRAVEL_PX))
      : Math.max(lo, Math.min(start, hi - MIN_TRAVEL_PX));
    finger = { along, cross: horizontal ? at.y : at.x, horizontal, lo, hi, sign, started: false };
    idle = 0;
    touch(finger, true);
  }

  function release(): void {
    if (!finger) return;
    touch(finger, false);
    finger = null;
  }

  function stop(): void {
    clearInterval(timer);
    timer = undefined;
  }

  function tick(): void {
    if (!finger) {
      if (Math.abs(pending) >= MIN_DRAG_PX) press();
      else stop();
      return;
    }
    const left = Math.trunc(pending);
    if (left === 0) {
      if (++idle < IDLE_TICKS) return;
      release();
      stop();
      return;
    }
    idle = 0;
    // 第一步只走到系统认出滑动为止：这一步的位移会被系统吃掉。之后每拍走剩下的一半，越走越慢：iOS 按最后几步的速度算惯性，
    // 走完突然停住的话，按着不动 130 ms 再抬起也会甩出去约 600 pt；减速到 1 像素就不会（2026-12-23 iOS 18.3 Safari 实测各 6 次）
    const step = Math.sign(left) * (finger.started ? Math.round(Math.abs(left) / 2) : Math.min(Math.abs(left), MIN_DRAG_PX));
    finger.started = true;
    const from = finger.along;
    finger.along = Math.max(finger.lo, Math.min(finger.hi, from + finger.sign * step));
    const moved = (finger.along - from) * finger.sign;
    pending -= moved;
    if (moved !== 0) touch(finger, true);
    // 走到头了：抬起，下一拍从鼠标的位置重新按下接着走
    if (moved !== step) release();
  }

  return {
    wheel(dy, p) {
      pending += dy * SCALE;
      at = p;
      if (timer !== undefined || Math.abs(pending) < MIN_DRAG_PX) return;
      timer = setInterval(tick, TICK_MS);
      tick();
    },
    /** 鼠标按下、失焦、转屏、换设备：立即抬起，没走完的不要了。 */
    cancel() {
      pending = 0;
      stop();
      release();
    },
  };
}
