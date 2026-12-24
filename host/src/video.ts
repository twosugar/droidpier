// 真机视频（BIN_VIDEO）的解码：配置包里的 SPS/PPS 拼在关键帧前，交给 WebCodecs。做法见 docs/superpowers/specs/2026-11-13-real-device-design.md「原型实测」
import type { VideoHeader } from "../../shared/protocol.ts";

/** 解码队列积压超过这么多就丢 P 帧，请求关键帧重新开始（2026-11-13 原型取值）。 */
const MAX_QUEUE = 8;

/** 从 Annex B 码流里找 SPS（NAL 类型 7），取 profile / constraint / level 拼成 WebCodecs 的 codec 串。 */
export function codecFromSps(annexB: Uint8Array): string {
  for (let i = 0; i + 6 < annexB.length; i++) {
    if (annexB[i] === 0 && annexB[i + 1] === 0 && annexB[i + 2] === 1 && (annexB[i + 3] & 0x1f) === 7) {
      const hex = (n: number) => n.toString(16).padStart(2, "0");
      return `avc1.${hex(annexB[i + 4])}${hex(annexB[i + 5])}${hex(annexB[i + 6])}`;
    }
  }
  return "avc1.42001f";
}

/** SPS 里带 chroma_format_idc 等字段的 profile（H.264 7.3.2.1.1）。 */
const HIGH_PROFILES = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135]);

/**
 * 配置包的 SPS 没带 VUI 时补上一份，声明帧不用重排（max_num_reorder_frames = 0）。
 * 没有这个声明，解码器得当作后面可能有要先显示的帧，攒满缓冲才出：iOS 模拟器的 1206x2622（VideoToolbox 编码，不带 VUI）
 * 在 Chrome 里每帧晚 8 帧、约 135 ms，画面停下时最后 8 帧压在解码器里出不来；
 * 补上后每帧 1–3 ms（2026-12-24 实测）。页面收到的流都按到达顺序显示，没有要重排的帧。
 * 已经带 VUI 的、看不懂的原样返回。
 */
export function withoutReorder(config: Uint8Array): Uint8Array {
  // SPS 的起止：起始码 00 00 01 之后，到下一个起始码（可能是 00 00 00 01）或末尾
  let start = -1;
  let end = config.length;
  for (let i = 0; i + 3 < config.length; i++) {
    if (config[i] !== 0 || config[i + 1] !== 0 || config[i + 2] !== 1) continue;
    if (start >= 0) {
      end = i;
      break;
    }
    if ((config[i + 3] & 0x1f) === 7) start = i + 3;
  }
  if (start < 0) return config;
  while (end > start && config[end - 1] === 0) end--;

  // 去掉防竞争字节（00 00 03 里的 03），展开成位
  const bits: number[] = [];
  for (let i = start; i < end; i++) {
    if (i >= start + 2 && config[i] === 3 && config[i - 1] === 0 && config[i - 2] === 0) continue;
    for (let k = 7; k >= 0; k--) bits.push((config[i] >> k) & 1);
  }
  let p = 8; // NAL 头
  const u = (n: number) => {
    let v = 0;
    while (n-- > 0) v = v * 2 + (bits[p++] ?? 0);
    return v;
  };
  const ue = () => {
    let zeros = 0;
    while (p < bits.length && !bits[p]) {
      zeros++;
      p++;
    }
    p++;
    return 2 ** zeros - 1 + u(zeros);
  };
  const profile = u(8);
  u(16); // constraint 标志、level
  ue(); // seq_parameter_set_id
  if (HIGH_PROFILES.has(profile)) {
    if (ue() === 3) u(1); // chroma_format_idc、separate_colour_plane_flag
    ue(); // bit_depth_luma_minus8
    ue(); // bit_depth_chroma_minus8
    u(1); // qpprime_y_zero_transform_bypass_flag
    if (u(1)) return config; // 带缩放矩阵的没见过，不解析
  }
  ue(); // log2_max_frame_num_minus4
  const pocType = ue();
  if (pocType === 0) ue(); // log2_max_pic_order_cnt_lsb_minus4
  else if (pocType === 1) return config; // 同上，没见过
  const refs = ue(); // max_num_ref_frames
  u(1); // gaps_in_frame_num_value_allowed_flag
  ue(); // 宽
  ue(); // 高
  if (!u(1)) u(1); // frame_mbs_only_flag、mb_adaptive_frame_field_flag
  u(1); // direct_8x8_inference_flag
  if (u(1)) for (let i = 0; i < 4; i++) ue(); // 裁剪
  if (p >= bits.length || bits[p]) return config; // 解析越界，或者已经有 VUI

  const out = bits.slice(0, p);
  const putUe = (v: number) => {
    const s = (v + 1).toString(2);
    for (let i = 1; i < s.length; i++) out.push(0);
    for (const c of s) out.push(Number(c));
  };
  out.push(1); // vui_parameters_present_flag
  // 宽高比、overscan、视频信号、色度位置、时间、NAL HRD、VCL HRD、pic_struct：都没有
  out.push(0, 0, 0, 0, 0, 0, 0, 0);
  out.push(1); // bitstream_restriction_flag
  out.push(1); // motion_vectors_over_pic_boundaries_flag
  putUe(0); // max_bytes_per_pic_denom：不限
  putUe(0); // max_bits_per_mb_denom：不限
  putUe(16); // log2_max_mv_length_horizontal
  putUe(16); // log2_max_mv_length_vertical
  putUe(0); // max_num_reorder_frames
  putUe(refs); // max_dec_frame_buffering：不能小于参考帧数
  out.push(1); // 结尾的 1，再补 0 到整字节
  while (out.length % 8) out.push(0);

  const sps: number[] = [];
  let zeros = 0;
  for (let i = 0; i < out.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = b * 2 + out[i + k];
    if (zeros >= 2 && b <= 3) {
      sps.push(3);
      zeros = 0;
    }
    sps.push(b);
    zeros = b === 0 ? zeros + 1 : 0;
  }
  const res = new Uint8Array(start + sps.length + config.length - end);
  res.set(config.subarray(0, start));
  res.set(sps, start);
  res.set(config.subarray(end), start + sps.length);
  return res;
}

/**
 * 给 requestRestart 限频：gapMs 内最多发一次，窗口内再来的合并成一次、窗口结束时补发。
 * 不能直接丢：iOS 模拟器不会自己出关键帧，丢掉的那次之后画面要是停了，就再没有帧来触发下一次请求，页面一直停在旧画面上。
 */
export function createRestartLimiter(o: { send(): void; gapMs: number; now?(): number }): () => void {
  const now = o.now ?? Date.now;
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = () => {
    timer = undefined;
    last = now();
    o.send();
  };
  return () => {
    if (timer !== undefined) return;
    const wait = last + o.gapMs - now();
    if (wait <= 0) send();
    else timer = setTimeout(send, wait);
  };
}

export type Decoder = { decode(key: boolean, data: Uint8Array): void; close(): void; queueSize(): number };

/**
 * 按包到达顺序喂解码器：配置包换解码器，换完等关键帧；关键帧前拼上配置包。
 * 解码器出错（坏包、硬件解码器被回收）后就不能再用了：丢掉它并调用 requestRestart，让网关重发配置包和关键帧。
 * 积压丢帧后也要请求：iOS 模拟器不会自己出关键帧，光等着画面就一直定住。
 */
export function createVideoPipe(o: { makeDecoder(codec: string, onError: () => void): Decoder; requestRestart?(): void }) {
  let decoder: Decoder | null = null;
  let config: Uint8Array | null = null;
  let gotKey = false;
  // 积压丢过帧、还没等到新的配置包或关键帧
  let overflowed = false;
  return {
    push(h: VideoHeader, data: Uint8Array) {
      if (h.config) {
        config = withoutReorder(data.slice());
        decoder?.close();
        const d: Decoder = o.makeDecoder(codecFromSps(config), () => {
          if (decoder !== d) return;
          d.close();
          decoder = null;
          o.requestRestart?.();
        });
        decoder = d;
        gotKey = false;
        overflowed = false;
        return;
      }
      if (!decoder) return;
      if (!h.key) {
        if (!gotKey) {
          // 页面在后台时 requestRestart 不发：等到之前每来一帧都再请求
          if (overflowed) o.requestRestart?.();
          return;
        }
        // 后面的 P 帧都引用这一帧，丢了就得一直等到下一个关键帧，否则花屏
        if (decoder.queueSize() > MAX_QUEUE) {
          gotKey = false;
          overflowed = true;
          o.requestRestart?.();
          return;
        }
      }
      if (h.key) {
        gotKey = true;
        overflowed = false;
      }
      let payload = data;
      if (h.key && config) {
        payload = new Uint8Array(config.length + data.length);
        payload.set(config);
        payload.set(data, config.length);
      }
      decoder.decode(h.key, payload);
    },
    close() {
      decoder?.close();
      decoder = null;
    },
  };
}

/** WebCodecs 的薄封装：不传 description，按 Annex B 解码；只在浏览器里用。 */
export function webCodecsDecoder(codec: string, onFrame: (f: VideoFrame) => void, onError: (e: Error) => void): Decoder {
  const d = new VideoDecoder({ output: onFrame, error: (e) => onError(e instanceof Error ? e : new Error(String(e))) });
  d.configure({ codec, optimizeForLatency: true, hardwareAcceleration: "prefer-hardware" });
  // 时间戳只用来让解码器保持顺序，不参与延迟计算
  let ts = 0;
  return {
    decode(key, data) {
      if (d.state !== "configured") return;
      d.decode(new EncodedVideoChunk({ type: key ? "key" : "delta", timestamp: ts++, data }));
    },
    close() {
      if (d.state !== "closed") d.close();
    },
    queueSize: () => d.decodeQueueSize,
  };
}
