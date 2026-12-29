// 缩小 PNG：用系统自带的 sips（网关只跑在 macOS 上），不为这一件事带一个图像库。
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** 把 PNG 缩到 width×height，返回 PNG。sips 只认文件，写进临时目录再读回来。 */
export async function resizePng(png: Buffer, width: number, height: number): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "droidpier-shot-"));
  const src = join(dir, "in.png");
  const out = join(dir, "out.png");
  try {
    await writeFile(src, png);
    await new Promise<void>((resolve, reject) =>
      // sips 的 -z 先高后宽
      execFile("/usr/bin/sips", ["-z", String(height), String(width), src, "--out", out], { timeout: 15_000 }, (e) => (e ? reject(new Error(`缩小截图失败：${e.message}`)) : resolve())),
    );
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
