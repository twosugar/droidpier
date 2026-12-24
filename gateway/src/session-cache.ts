import type { EmulatorSession } from "./emulator.ts";

/** 分屏里的一格拿着的会话；release 归还（多次调用只算一次）。 */
export type SessionView = { session: EmulatorSession; release(): void };

/** name 是不是这个会话的设备：真机、iOS 模拟器按 id，模拟器按 AVD 名（iOS 会话的 avdName 只是截图文件名）。 */
const isDevice = (s: EmulatorSession, name: string) => s.id === name || (s.kind === "emulator" && s.avdName === name);

/**
 * 缓存一个会话：没找到或会话报告退出后清空，下次调用时重新发现。
 * use(name) 只发现这个 AVD，找到就替换缓存并关闭旧会话；找不到返回 null，缓存不变。
 * view(name) 不动缓存，另外拿一台设备的会话（分屏）：同一台设备只开一个会话，缓存和各格共用，最后一个用的人走了才关。
 */
export function cachedSession(discover: (avdName?: string) => Promise<EmulatorSession | null>) {
  let current: Promise<EmulatorSession | null> | null = null;
  /** 分屏正在用的会话 → 有几格在用。 */
  const views = new Map<EmulatorSession, number>();
  const viewed = (name: string) => [...views.keys()].find((s) => isDevice(s, name));
  // 只清自己那一份：切换后旧会话再退出，不能把新缓存清掉
  const track = (p: Promise<EmulatorSession | null>) => {
    const drop = () => {
      if (current === p) current = null;
    };
    p.then((s) => (s ? s.onClosed(drop) : drop()), drop);
    return p;
  };
  const cached = () => current?.catch(() => null) ?? Promise.resolve(null);
  const get = (): Promise<EmulatorSession | null> => (current ??= track(discover()));
  const switchTo = async (avdName: string): Promise<EmulatorSession | null> => {
    const s = viewed(avdName) ?? (await discover(avdName));
    if (!s) return null;
    const old = await cached();
    current = track(Promise.resolve(s));
    if (old && old !== s && !views.has(old)) old.close();
    return s;
  };
  const openView = async (name: string): Promise<SessionView | null> => {
    const cur = await cached();
    const s = cur && isDevice(cur, name) ? cur : (viewed(name) ?? (await discover(name)));
    if (!s) return null;
    if (!views.has(s)) s.onClosed(() => void views.delete(s));
    views.set(s, (views.get(s) ?? 0) + 1);
    let released = false;
    return {
      session: s,
      release() {
        const n = views.get(s);
        if (released || n === undefined) return;
        released = true;
        if (n > 1) return void views.set(s, n - 1);
        views.delete(s);
        // 当前设备还是它就留着；等缓存那份定下来再看，换设备可能正在进行
        chain = chain.then(async () => {
          if (!views.has(s) && (await cached()) !== s) s.close();
        }).catch(() => {});
      },
    };
  };
  // use、view 串行执行：并发时两次都读到同一个旧会话，先建的新会话就没人关
  let chain: Promise<unknown> = Promise.resolve();
  const serially = <T>(job: () => Promise<T>): Promise<T> => {
    const r = chain.then(job);
    chain = r.catch(() => {});
    return r;
  };
  get.use = (avdName: string) => serially(() => switchTo(avdName));
  get.view = (name: string) => serially(() => openView(name));
  return get;
}
