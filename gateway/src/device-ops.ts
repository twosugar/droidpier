// MCP 用的设备操作：读界面元素、打开链接、启动和结束 App。Android 走 adb，iOS 模拟器走 simctl 和画面程序的 tree 模式；
// 两边对外是同一套接口（gateway/src/mcp-tools.ts 的 ui_tree、open_url、launch_app、terminate_app）。
import { isIosSimUdid, type Rotation } from "../../shared/protocol.ts";
import { androidUiTree, iosUiTree, type IosAxDump, type UiTree } from "../../shared/ui-tree.ts";
import { parseWmSize } from "./inspect.ts";

type Size = { width: number; height: number };

export type DeviceOps = {
  /** 这台设备现在的界面元素。device 是竖屏面板像素、rotation 是界面方向（会话里的值）：iOS 的元素坐标要靠它们换算。 */
  uiTree(id: string, device: Size, rotation: Rotation): Promise<UiTree>;
  openUrl(id: string, url: string): Promise<void>;
  /** 启动 App；已经在运行时切到前台。app 是包名或 bundle id。 */
  launchApp(id: string, app: string): Promise<void>;
  /** 结束 App；没在运行时也算成功。 */
  terminateApp(id: string, app: string): Promise<void>;
};

/** uiautomator 要先等界面静止（它自己最多等 10 秒）再读，平常 2–4 秒（2026-12-29 API 34 模拟器实测 3.9 秒）。 */
const UI_DUMP_TIMEOUT_MS = 20_000;
const SHELL_TIMEOUT_MS = 10_000;

/** 包名、bundle id 里能有的字符；别的一律不往命令里放。 */
const APP_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
/** am 失败时退出码照样是 0，原因写在 stderr 的「Error:」那一行（所以命令后面都带 2>&1；2026-12-29 API 34 实测）。 */
const amError = (out: string) => /^Error:?\s*(.*)$/m.exec(out)?.[1] ?? (/^Error type \d+/m.test(out) ? out.trim() : null);

export function createDeviceOps(deps: {
  /** adb -s <id> <args> 的输出。 */
  adb(id: string, args: string[], timeoutMs: number): Promise<string>;
  /** xcrun simctl <args> 的输出；失败时 reject，message 是 simctl 说的原因。 */
  simctl(args: string[]): Promise<string>;
  /** iOS 模拟器前台 App 的辅助功能元素（gateway/src/ios-sim.ts 的 createHelperSpawner）；device、rotation 同 uiTree。 */
  iosTree(udid: string, device: Size, rotation: Rotation): Promise<IosAxDump>;
}): DeviceOps {
  const checked = (app: string) => {
    if (!APP_ID.test(app)) throw new Error(`app 要是包名（Android）或 bundle id（iOS），如 com.example.app：${app}`);
    return app;
  };
  return {
    async uiTree(id, device, rotation) {
      if (isIosSimUdid(id)) return iosUiTree(await deps.iosTree(id, device, rotation), rotation % 180 === 90 ? { width: device.height, height: device.width } : device);
      const out = await deps.adb(id, ["exec-out", "uiautomator", "dump", "/dev/tty"], UI_DUMP_TIMEOUT_MS);
      const size = parseWmSize(await deps.adb(id, ["shell", "wm", "size"], SHELL_TIMEOUT_MS));
      if (!size) throw new Error("读不到设备的屏幕大小（adb shell wm size）");
      return androidUiTree(out, size);
    },
    async openUrl(id, url) {
      if (isIosSimUdid(id)) {
        await deps.simctl(["openurl", id, url]).catch((e: Error) => {
          throw new Error(`打不开这个链接（没有 App 认它？）：${e.message}`);
        });
        return;
      }
      const err = amError(await deps.adb(id, ["shell", `am start -a android.intent.action.VIEW -d ${quote(url)} 2>&1`], SHELL_TIMEOUT_MS));
      if (err !== null) throw new Error(`打不开这个链接（没有 App 认它？）：${err}`);
    },
    async launchApp(id, app) {
      checked(app);
      if (isIosSimUdid(id)) {
        await deps.simctl(["launch", id, app]).catch((e: Error) => {
          throw new Error(`启动不了 ${app}（没有安装？）：${e.message}`);
        });
        return;
      }
      // 先问出启动入口再 am start：monkey -p 也能启动，但它会改设备的自动旋转设置
      const entry = (await deps.adb(id, ["shell", "cmd", "package", "resolve-activity", "--brief", "-c", "android.intent.category.LAUNCHER", app], SHELL_TIMEOUT_MS)).trim().split("\n").pop()?.trim() ?? "";
      if (!entry.startsWith(`${app}/`)) throw new Error(`启动不了 ${app}：设备上没有这个 App，或者它没有启动入口`);
      const err = amError(await deps.adb(id, ["shell", `am start -n ${quote(entry)} 2>&1`], SHELL_TIMEOUT_MS));
      if (err !== null) throw new Error(`启动不了 ${app}：${err}`);
    },
    async terminateApp(id, app) {
      checked(app);
      if (isIosSimUdid(id)) {
        await deps.simctl(["terminate", id, app]).catch((e: Error) => {
          // 没在运行时 simctl 报「found nothing to terminate」：要的就是它不在运行
          if (!/found nothing to terminate/i.test(e.message)) throw new Error(`结束不了 ${app}：${e.message}`);
        });
        return;
      }
      await deps.adb(id, ["shell", "am", "force-stop", app], SHELL_TIMEOUT_MS);
    },
  };
}
