import { test } from "node:test";
import assert from "node:assert/strict";
import { createDeviceOps } from "../src/device-ops.ts";

const SIM = "ABED15F1-B014-4336-B259-0AD56DCF17A5";
const XML = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="1"><node index="0" text="LOGIN" resource-id="com.a:id/btn" class="android.widget.Button" package="com.a" content-desc="" clickable="true" enabled="true" bounds="[62,990][1018,1128]" /></hierarchy>UI hierchary dumped to: /dev/tty`;

/** 假的 adb、simctl：记下每条命令，按命令里的字回话。 */
function setup(o: { adb?: (args: string[]) => string; simctl?: (args: string[]) => string } = {}) {
  const calls: string[] = [];
  const ops = createDeviceOps({
    adb: async (id, args) => {
      calls.push(`adb ${id} ${args.join(" ")}`);
      return o.adb?.(args) ?? "";
    },
    simctl: async (args) => {
      calls.push(`simctl ${args.join(" ")}`);
      return o.simctl?.(args) ?? "";
    },
    iosTree: async (udid, device, rotation) => {
      calls.push(`tree ${udid} ${device.width}x${device.height} ${rotation}`);
      return { scale: 3, nodes: [{ role: "AXButton", label: "通用", frame: [20, 322, 362, 44], enabled: true, parent: -1 }] };
    },
  });
  return { ops, calls };
}

test("uiTree（Android）：uiautomator dump 加 wm size；设备横着时屏幕宽高对调", async () => {
  const s = setup({ adb: (a) => (a[0] === "exec-out" ? XML : "Physical size: 1080x2340\n") });
  const t = await s.ops.uiTree("emulator-5554", { width: 1080, height: 2340 }, 90);
  assert.deepEqual(s.calls, ["adb emulator-5554 exec-out uiautomator dump /dev/tty", "adb emulator-5554 shell wm size"]);
  assert.deepEqual({ width: t.width, height: t.height }, { width: 2340, height: 1080 });
  assert.deepEqual(t.nodes.map((n) => [n.type, n.text, n.id, n.bounds]), [["Button", "LOGIN", "com.a:id/btn", [62, 990, 1018, 1128]]]);
});

test("uiTree（iOS 模拟器）：读画面程序给的元素，按界面方向算屏幕大小", async () => {
  const s = setup();
  const t = await s.ops.uiTree(SIM, { width: 1206, height: 2622 }, 90);
  assert.deepEqual(s.calls, [`tree ${SIM} 1206x2622 90`]);
  assert.deepEqual({ width: t.width, height: t.height }, { width: 2622, height: 1206 });
  assert.deepEqual(t.nodes[0].bounds, [60, 966, 1146, 1098]);
});

test("openUrl：Android 把链接整个引起来交给 am start，am 说 Error 时失败；iOS 用 simctl openurl", async () => {
  const ok = setup({ adb: () => "Starting: Intent { act=android.intent.action.VIEW dat=lb://a/... }\n" });
  await ok.ops.openUrl("emulator-5554", "lb://a/b?x=1&y='2'; reboot");
  // 链接里的引号、分号、& 都在单引号里，设备上的 shell 不会把它们当命令
  assert.deepEqual(ok.calls, [`adb emulator-5554 shell am start -a android.intent.action.VIEW -d 'lb://a/b?x=1&y='\\''2'\\''; reboot' 2>&1`]);
  const bad = setup({ adb: () => "Starting: Intent { act=android.intent.action.VIEW dat=nope://x }\nError: Activity not started, unable to resolve Intent { act=android.intent.action.VIEW dat=nope://x flg=0x10000000 }\n" });
  await assert.rejects(bad.ops.openUrl("emulator-5554", "nope://x"), /打不开这个链接.*Activity not started, unable to resolve Intent/);
  const ios = setup();
  await ios.ops.openUrl(SIM, "lb://a");
  assert.deepEqual(ios.calls, [`simctl openurl ${SIM} lb://a`]);
  const iosBad = setup({ simctl: () => { throw new Error("The operation couldn’t be completed. (OSStatus error -10814.)"); } });
  await assert.rejects(iosBad.ops.openUrl(SIM, "nope://x"), /打不开这个链接.*-10814/);
});

test("launchApp：Android 先问出启动入口再启动，没有这个 App 时说清楚；iOS 用 simctl launch", async () => {
  const ok = setup({ adb: (a) => (a.includes("resolve-activity") ? "priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=false\ncom.a/.ui.MainActivity\n" : "Starting: Intent { cmp=com.a/.ui.MainActivity }\n") });
  await ok.ops.launchApp("emulator-5554", "com.a");
  assert.deepEqual(ok.calls, [
    "adb emulator-5554 shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER com.a",
    "adb emulator-5554 shell am start -n 'com.a/.ui.MainActivity' 2>&1",
  ]);
  const missing = setup({ adb: () => "No activity found\n" });
  await assert.rejects(missing.ops.launchApp("emulator-5554", "com.nope"), /启动不了 com\.nope：设备上没有这个 App/);
  assert.equal(missing.calls.length, 1);
  const ios = setup({ simctl: () => "com.a: 4242\n" });
  await ios.ops.launchApp(SIM, "com.a");
  assert.deepEqual(ios.calls, [`simctl launch ${SIM} com.a`]);
});

test("terminateApp：Android 强行停止；iOS 上没在运行也算成功，别的错照报", async () => {
  const a = setup();
  await a.ops.terminateApp("emulator-5554", "com.a");
  assert.deepEqual(a.calls, ["adb emulator-5554 shell am force-stop com.a"]);
  const idle = setup({ simctl: () => { throw new Error("An error was encountered processing the command (domain=NSPOSIXErrorDomain, code=3):\nSimulator device failed to terminate com.a.\nfound nothing to terminate"); } });
  await idle.ops.terminateApp(SIM, "com.a");
  const broken = setup({ simctl: () => { throw new Error("Invalid device: X"); } });
  await assert.rejects(broken.ops.terminateApp(SIM, "com.a"), /结束不了 com\.a：Invalid device/);
});

test("app 不是包名的样子时不往命令里放", async () => {
  const s = setup();
  await assert.rejects(s.ops.launchApp("emulator-5554", "com.a; reboot"), /app 要是包名/);
  await assert.rejects(s.ops.terminateApp(SIM, "$(reboot)"), /app 要是包名/);
  assert.deepEqual(s.calls, []);
});
