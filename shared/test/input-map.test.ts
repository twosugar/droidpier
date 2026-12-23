import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fromDevice, toDevice, toVideo, keyToMsg, leavesScreen, shortcutToMsg, textToMsgs, pasteToMsgs, inputToMsgs } from "../input-map.ts";

describe("toDevice", () => {
  it("正常换算", () => {
    assert.deepEqual(
      toDevice({ x: 270, y: 585 }, { left: 0, top: 0, width: 540, height: 1170 }, { width: 1080, height: 2340 }),
      { x: 540, y: 1170 }
    );
  });

  it("超出范围夹住", () => {
    assert.deepEqual(
      toDevice({ x: -5, y: 2000 }, { left: 0, top: 0, width: 540, height: 1170 }, { width: 1080, height: 2340 }),
      { x: 0, y: 2339 }
    );
  });

  it("有偏移的 rect", () => {
    assert.deepEqual(
      toDevice({ x: 110, y: 20 }, { left: 100, top: 10, width: 540, height: 1170 }, { width: 1080, height: 2340 }),
      { x: 20, y: 20 }
    );
  });
});

// 真机核对（Pixel_5_API_34，模拟器 32.1.14，开 pointer_location 看触点）：rotation 是设备顺时针转过的角度，
// 画面始终是人眼看到的方向；表里是画布 左上、右上、左下、右下 四个角落到竖屏面板上的坐标。
const PORTRAIT_RECT = { left: 0, top: 0, width: 540, height: 1170 };
const LANDSCAPE_RECT = { left: 0, top: 0, width: 1170, height: 540 };
const DEV = { width: 1080, height: 2340 };
const CORNERS: Array<[0 | 90 | 180 | 270, Array<[number, number]>]> = [
  [0, [[0, 0], [1079, 0], [0, 2339], [1079, 2339]]],
  [90, [[0, 2339], [0, 0], [1079, 2339], [1079, 0]]],
  [180, [[1079, 2339], [0, 2339], [1079, 0], [0, 0]]],
  [270, [[1079, 0], [1079, 2339], [0, 0], [0, 2339]]],
];

describe("toDevice 旋转", () => {
  it("横屏 90° 时画布左上角落到设备 (0, 2339)", () => {
    assert.deepEqual(toDevice({ x: 0, y: 0 }, LANDSCAPE_RECT, DEV, 90), { x: 0, y: 2339 });
  });

  for (const [rotation, expected] of CORNERS) {
    it(`${rotation}° 画布四角映射到设备四角`, () => {
      const rect = rotation % 180 === 0 ? PORTRAIT_RECT : LANDSCAPE_RECT;
      const pts = [[0, 0], [rect.width, 0], [0, rect.height], [rect.width, rect.height]];
      assert.deepEqual(
        pts.map(([x, y]) => toDevice({ x, y }, rect, DEV, rotation)),
        expected.map(([x, y]) => ({ x, y }))
      );
    });
  }

  it("90° 时实测点：画布 (2040/2, 100/2) 落到面板 (100, 300)", () => {
    assert.deepEqual(toDevice({ x: 1020, y: 50 }, LANDSCAPE_RECT, DEV, 90), { x: 100, y: 300 });
  });

  it("270° 时实测点：画布 (300/2, 980/2) 落到面板 (100, 300)", () => {
    assert.deepEqual(toDevice({ x: 150, y: 490 }, LANDSCAPE_RECT, DEV, 270), { x: 100, y: 300 });
  });
});

const base = { metaKey: false, ctrlKey: false, altKey: false, isComposing: false };

describe("keyToMsg", () => {
  it("单字符 keydown → keypress", () => {
    assert.deepEqual(
      keyToMsg({ key: "a", ...base }, "keydown"),
      { t: "key", key: "a", eventType: "keypress" }
    );
  });

  it("单字符 keyup → null", () => {
    assert.equal(keyToMsg({ key: "a", ...base }, "keyup"), null);
  });

  it("metaKey → null", () => {
    assert.equal(keyToMsg({ key: "r", ...base, metaKey: true }, "keydown"), null);
  });

  it("功能键 keyup", () => {
    assert.deepEqual(
      keyToMsg({ key: "Backspace", ...base }, "keyup"),
      { t: "key", key: "Backspace", eventType: "keyup" }
    );
  });

  it("isComposing → null", () => {
    assert.equal(keyToMsg({ key: "Process", ...base, isComposing: true }, "keydown"), null);
  });
});

describe("离开画面的键", () => {
  it("只按 Tab 仍然发给 Android（按下和松开都发）", () => {
    assert.equal(leavesScreen({ key: "Tab", ...base, shiftKey: false }), false);
    assert.deepEqual(keyToMsg({ key: "Tab", ...base, shiftKey: false }, "keydown"), { t: "key", key: "Tab", eventType: "keydown" });
    assert.deepEqual(keyToMsg({ key: "Tab", ...base, shiftKey: false }, "keyup"), { t: "key", key: "Tab", eventType: "keyup" });
  });

  it("Shift+Tab 是离开画面的键，按下和松开都不发给 Android", () => {
    assert.equal(leavesScreen({ key: "Tab", ...base, shiftKey: true }), true);
    assert.equal(keyToMsg({ key: "Tab", ...base, shiftKey: true }, "keydown"), null);
    assert.equal(keyToMsg({ key: "Tab", ...base, shiftKey: true }, "keyup"), null);
  });

  it("Escape 和 Shift+Escape 仍然发给 Android", () => {
    assert.deepEqual(keyToMsg({ key: "Escape", ...base, shiftKey: true }, "keydown"), { t: "key", key: "Escape", eventType: "keydown" });
    assert.equal(leavesScreen({ key: "Escape", ...base, shiftKey: true }), false);
  });

  it("带 Ctrl、Alt、Cmd 的 Shift+Tab 不算（Ctrl+Shift+Tab 是浏览器切标签页）", () => {
    assert.equal(leavesScreen({ key: "Tab", ...base, shiftKey: true, ctrlKey: true }), false);
    assert.equal(leavesScreen({ key: "Tab", ...base, shiftKey: true, altKey: true }), false);
    assert.equal(leavesScreen({ key: "Tab", ...base, shiftKey: true, metaKey: true }), false);
  });
});

describe("textToMsgs", () => {
  it("纯 ASCII 拆成逐字符", () => {
    assert.equal(textToMsgs("hi").length, 2);
  });

  it("含非 ASCII → text 消息", () => {
    assert.deepEqual(textToMsgs("中文 abc"), [{ t: "text", text: "中文 abc" }]);
  });
});

describe("pasteToMsgs", () => {
  it("粘贴 ASCII 也只发一条 text", () => {
    const url = "https://example.com/a?b=" + "x".repeat(2000);
    assert.deepEqual(pasteToMsgs(url), [{ t: "text", text: url }]);
  });

  it("空内容不发", () => {
    assert.deepEqual(pasteToMsgs(""), []);
  });
});

describe("inputToMsgs", () => {
  it("非组字的 insertText（Option 字符、表情面板）发出去", () => {
    assert.deepEqual(inputToMsgs({ isComposing: false, inputType: "insertText", data: "©" }), [{ t: "text", text: "©" }]);
    assert.deepEqual(inputToMsgs({ isComposing: false, inputType: "insertText", data: "😀" }), [{ t: "text", text: "😀" }]);
  });

  it("组字中、组字文本、删除、没有 data 都不发", () => {
    assert.deepEqual(inputToMsgs({ isComposing: true, inputType: "insertText", data: "a" }), []);
    assert.deepEqual(inputToMsgs({ isComposing: false, inputType: "insertCompositionText", data: "中" }), []);
    assert.deepEqual(inputToMsgs({ isComposing: false, inputType: "deleteContentBackward", data: null }), []);
    assert.deepEqual(inputToMsgs({ isComposing: false, inputType: "insertText", data: null }), []);
  });
});

describe("shortcutToMsg", () => {
  const cmd = { metaKey: true, ctrlKey: false, altKey: false, shiftKey: false };
  const press = (key: string) => ({ t: "key", key, eventType: "keypress" });

  it("照 Android Studio 模拟器的键位按设备按键", () => {
    assert.deepEqual(shortcutToMsg({ key: "s", ...cmd }), { t: "screenshot" });
    assert.deepEqual(shortcutToMsg({ key: "p", ...cmd }), press("Power"));
    assert.deepEqual(shortcutToMsg({ key: "o", ...cmd }), press("AppSwitch"));
    assert.deepEqual(shortcutToMsg({ key: "Backspace", ...cmd }), press("GoBack"));
    assert.deepEqual(shortcutToMsg({ key: "=", ...cmd }), press("AudioVolumeUp"));
    assert.deepEqual(shortcutToMsg({ key: "-", ...cmd }), press("AudioVolumeDown"));
    assert.deepEqual(shortcutToMsg({ key: "ArrowLeft", ...cmd }), { t: "rotate", dir: "left" });
    assert.deepEqual(shortcutToMsg({ key: "ArrowRight", ...cmd }), { t: "rotate" });
  });

  it("主页是 Shift+Cmd+H，大小写都认", () => {
    assert.deepEqual(shortcutToMsg({ key: "H", ...cmd, shiftKey: true }), press("GoHome"));
    assert.deepEqual(shortcutToMsg({ key: "h", ...cmd, shiftKey: true }), press("GoHome"));
    assert.equal(shortcutToMsg({ key: "h", ...cmd }), null);
  });

  it("不带 Cmd、多按了 Ctrl / Option / Shift 都不算", () => {
    assert.equal(shortcutToMsg({ key: "p", ...cmd, metaKey: false }), null);
    assert.equal(shortcutToMsg({ key: "p", ...cmd, ctrlKey: true }), null);
    assert.equal(shortcutToMsg({ key: "p", ...cmd, altKey: true }), null);
    assert.equal(shortcutToMsg({ key: "S", ...cmd, shiftKey: true }), null);
    // ⌘+（Shift+=）不是模拟器的键位，留给浏览器缩放
    assert.equal(shortcutToMsg({ key: "+", ...cmd, shiftKey: true }), null);
  });

  it("浏览器自己的快捷键留给浏览器", () => {
    for (const key of ["r", "w", "t", "v", "c"]) assert.equal(shortcutToMsg({ key, ...cmd }), null);
  });
});

describe("toVideo", () => {
  const portrait = { width: 864, height: 1920 };
  it("竖屏时等比映射", () => {
    assert.deepEqual(toVideo({ x: 100, y: 200 }, portrait, 0, portrait), { x: 100, y: 200 });
    assert.deepEqual(toVideo({ x: 432, y: 960 }, { width: 1080, height: 2400 }, 0, portrait), { x: 346, y: 768 });
  });
  it("横屏（90）时换到横向视频", () => {
    assert.deepEqual(toVideo({ x: 100, y: 200 }, portrait, 90, { width: 1920, height: 864 }), { x: 1720, y: 100 });
  });
  it("是 toDevice 的反函数（0 / 90 / 180 / 270）", () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const video = rotation % 180 ? { width: 1920, height: 864 } : portrait;
      const rect = { left: 0, top: 0, ...video };
      for (const p of [{ x: 10, y: 20 }, { x: 700, y: 500 }, { x: 1500, y: 800 }].filter((q) => q.x < video.width && q.y < video.height)) {
        const back = toVideo(toDevice(p, rect, portrait, rotation), portrait, rotation, video);
        assert.ok(Math.abs(back.x - p.x) <= 1 && Math.abs(back.y - p.y) <= 1, `${rotation} ${JSON.stringify(p)} → ${JSON.stringify(back)}`);
      }
    }
  });
  it("夹到视频范围内", () => {
    assert.deepEqual(toVideo({ x: 864, y: 1920 }, portrait, 0, portrait), { x: 863, y: 1919 });
  });
});

describe("fromDevice", () => {
  it("toDevice 的逆运算，4 个方向往返误差不超过 1 像素", () => {
    const device = { width: 1080, height: 2400 };
    for (const rotation of [0, 90, 180, 270] as const) {
      const rect = rotation % 180 ? { left: 40, top: 20, width: 800, height: 360 } : { left: 40, top: 20, width: 360, height: 800 };
      const c = { x: 140, y: 300 };
      const back = fromDevice(toDevice(c, rect, device, rotation), rect, device, rotation);
      assert.ok(Math.abs(back.x - c.x) <= 1 && Math.abs(back.y - c.y) <= 1, `rotation ${rotation}: ${JSON.stringify(back)}`);
    }
  });
});
