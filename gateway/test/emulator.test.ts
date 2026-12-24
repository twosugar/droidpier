import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFrameMessage } from "../src/emulator.ts";
import { BIN_FRAME, binKind, decodeFrameHeader, FRAME_HEADER_BYTES } from "../../shared/protocol.ts";

test("readFrameMessage：读出来的就是发给页面的消息，帧头在前、文件里的画面原样跟在后面", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "emu-frame-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const h = { seq: 41, width: 3, height: 2, tsMs: 123456 };
  const pixels = Buffer.from(Array.from({ length: 3 * 2 * 4 }, (_, i) => i + 1));
  const fh = await open(join(dir, "frame.raw"), "w+");
  t.after(() => fh.close());
  await fh.write(pixels, 0, pixels.length, 0);

  const msg = await readFrameMessage(fh, h);
  assert.equal(binKind(msg), BIN_FRAME);
  assert.deepEqual(decodeFrameHeader(msg), h);
  assert.deepEqual(msg.subarray(FRAME_HEADER_BYTES), pixels);

  // 模拟器把下一帧写在同一个文件里：再读是新的画面，上一条消息不跟着变
  await fh.write(Buffer.alloc(pixels.length, 9), 0, pixels.length, 0);
  const next = await readFrameMessage(fh, { ...h, seq: 42 });
  assert.deepEqual(next.subarray(FRAME_HEADER_BYTES), Buffer.alloc(pixels.length, 9));
  assert.deepEqual(msg.subarray(FRAME_HEADER_BYTES), pixels);
});
