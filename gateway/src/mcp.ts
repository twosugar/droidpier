// MCP（Model Context Protocol）服务端：每行一条 JSON-RPC 消息，只实现工具（tools）这一部分。
// 规范：https://modelcontextprotocol.io/specification/2026-07-28，只支持这一版：没有握手，每个请求在 _meta 里带协议版本和客户端信息。
// 传输在 gateway/src/mcp-socket.ts。

/** 工具返回的一段内容：文字，或一张图（base64）。 */
export type McpContent = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

/**
 * 一条 MCP 连接那头的 AI 会话。client 是它的请求里报的名字（clientInfo.name，如 claude-code），
 * dir 是 `droidpier mcp` 的工作目录（gateway/src/mcp-socket.ts 的招呼带来）；两个都没有时是没说身份的客户端。
 * task 是 AI 自己说的这次在做什么（name_session 工具）；doing 是它最近调的工具（gateway/src/mcp-tools.ts 记下）。
 */
export type McpClient = { client?: string; dir?: string; task?: string; doing?: string };

/** AI 说自己在做什么，最多这么多字：页面上设备上方只有一行。 */
export const TASK_MAX = 40;

/**
 * 目录名能不能用来认会话：临时目录、根目录、家目录不能。有的客户端由一个公共的后台进程启动 MCP 服务，
 * 目录就是 /tmp，每个会话都一样（2026-12-29 omp 实测）。
 */
function tellingDir(dir: string | undefined, home: string | undefined): string | undefined {
  if (!dir || dir === home || /^(\/private)?\/(tmp|var\/folders)(\/|$)/.test(dir)) return undefined;
  return dir.split("/").filter(Boolean).pop();
}

/**
 * 页面上标这个会话用的字，用来让人认出是自己开的哪个会话。AI 说了在做什么时是「做什么 · 最近的操作 · 客户端」，
 * 没说时是「客户端 · 目录名 · 最近的操作」；idleMs 满一分钟时在最近的操作后面写上过了几分钟（如 3m）。
 * 协议里没有会话的标题，客户端窗口上显示的那个标题这里拿不到。
 */
export function clientLabel(c: McpClient, o: { home?: string; idleMs?: number } = {}): string {
  const mins = Math.floor((o.idleMs ?? 0) / 60_000);
  const doing = c.doing ? `${c.doing}${mins ? ` · ${mins}m` : ""}` : undefined;
  const parts = c.task ? [c.task, doing, c.client] : [c.client || "AI", tellingDir(c.dir, o.home), doing];
  return parts.filter(Boolean).join(" · ");
}

/** 一个工具。run 抛错时把错误信息当工具失败（isError）回给 AI，不算协议错误。who 是调用它的那条连接。 */
export type McpTool = {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  annotations: McpAnnotations;
  run: (args: Record<string, unknown>, who: McpClient) => Promise<McpContent[]>;
};

/**
 * 告诉客户端这个工具会不会改东西，客户端据此决定要不要先问用户、丢了回话能不能重试。
 * 不写的按规范的默认值算：会改（readOnlyHint false）、可能改坏（destructiveHint true）、重复调有别的效果（idempotentHint false）。
 */
export type McpAnnotations = { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };

export const MCP_VERSION = "2026-07-28";
const META = "io.modelcontextprotocol/";
/** 工具表和说明在网关的一个版本里不变；网关会自动更新，所以只让客户端缓存五分钟。 */
const CACHE = { ttlMs: 300_000, cacheScope: "public" };

type Id = string | number;
/** 读不出请求的 id 时回话里不带 id。 */
const fail = (id: Id | undefined, code: number, message: string, data?: unknown) => JSON.stringify({ jsonrpc: "2.0", id, error: { code, message, data } });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** tools 每次取：设备、网关状态变了，工具表可以跟着变。 */
export function createMcpServer(opts: { name: string; version: string; instructions: string; tools: () => McpTool[] }) {
  const _meta = { [`${META}serverInfo`]: { name: opts.name, version: opts.version } };
  const reply = (id: Id, result: object) => JSON.stringify({ jsonrpc: "2.0", id, result: { resultType: "complete", ...result, _meta } });
  const unsupported = (id: Id, requested: unknown) =>
    fail(id, -32022, `Droidpier 只支持 MCP ${MCP_VERSION}：请更新 AI 客户端；客户端已经支持时，重开这个会话`, { supported: [MCP_VERSION], requested });
  // 每条连接上正在跑的工具调用；客户端取消后从这里拿掉，跑完也不再回话
  const running = new WeakMap<McpClient, Map<Id, object>>();
  return {
    /** 处理一行；要回话时返回回话那一行，通知和取消了的请求返回 null。who 是这条连接，请求里报的客户端名字记在上面。 */
    async handle(line: string, who: McpClient = {}): Promise<string | null> {
      let msg: { id?: unknown; method?: unknown; params?: any };
      try {
        msg = JSON.parse(line);
      } catch {
        return fail(undefined, -32700, "不是合法的 JSON");
      }
      if (!isObject(msg)) return fail(undefined, -32600, "不是请求");
      const id = typeof msg.id === "string" || Number.isInteger(msg.id) ? (msg.id as Id) : undefined;
      if (typeof msg.method !== "string") return "id" in msg ? fail(id, -32600, "不是请求") : null;
      // 没有 id 的是通知，不回话
      if (!("id" in msg)) {
        if (msg.method === "notifications/cancelled") running.get(who)?.delete(msg.params?.requestId);
        return null;
      }
      if (id === undefined) return fail(undefined, -32600, "id 要是字符串或整数");
      // 旧版的握手：回的错误里写明支持哪一版，旧客户端只能把它显示给用户
      if (msg.method === "initialize") return unsupported(id, msg.params?.protocolVersion);
      const meta = msg.params?._meta;
      const version = meta?.[`${META}protocolVersion`];
      if (typeof version !== "string") return fail(id, -32602, `请求的 _meta 里缺少 ${META}protocolVersion：Droidpier 只支持 MCP ${MCP_VERSION}。Droidpier 刚更新过时，重开这个 AI 会话；还不行就更新 AI 客户端`);
      if (version !== MCP_VERSION) return unsupported(id, version);
      if (!isObject(meta[`${META}clientCapabilities`])) return fail(id, -32602, `请求的 _meta 里缺少 ${META}clientCapabilities`);
      const name = meta[`${META}clientInfo`]?.name;
      if (typeof name === "string" && name) who.client = name.slice(0, 40);
      switch (msg.method) {
        case "server/discover":
          return reply(id, { supportedVersions: [MCP_VERSION], capabilities: { tools: {} }, instructions: opts.instructions, ...CACHE });
        case "tools/list":
          return reply(id, { tools: opts.tools().map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })), ...CACHE });
        case "tools/call": {
          const tool = opts.tools().find((t) => t.name === msg.params.name);
          if (!tool) return fail(id, -32602, `没有这个工具：${String(msg.params.name)}`);
          const args = msg.params.arguments;
          let calls = running.get(who);
          if (!calls) running.set(who, (calls = new Map()));
          const call = {};
          calls.set(id, call);
          let result: object;
          try {
            result = { content: await tool.run(isObject(args) ? args : {}, who) };
          } catch (e) {
            result = { content: [{ type: "text", text: (e as Error).message }], isError: true };
          }
          if (calls.get(id) !== call) return null;
          calls.delete(id);
          return reply(id, result);
        }
        default:
          return fail(id, -32601, `不支持的方法：${msg.method}`);
      }
    },
  };
}
