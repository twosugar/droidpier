// MCP（Model Context Protocol）服务端：每行一条 JSON-RPC 消息，只实现工具（tools）这一部分。
// 规范：https://modelcontextprotocol.io/specification/2025-06-18。传输在 gateway/src/mcp-socket.ts。

/** 工具返回的一段内容：文字，或一张图（base64）。 */
export type McpContent = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

/**
 * 一条 MCP 连接那头的 AI 会话。client 是它握手时报的名字（clientInfo.name，如 claude-code），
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
  run: (args: Record<string, unknown>, who: McpClient) => Promise<McpContent[]>;
};

const LATEST = "2025-06-18";
const KNOWN_VERSIONS = new Set([LATEST, "2025-03-26", "2024-11-05"]);

type Id = string | number | null;
const reply = (id: Id, result: unknown) => JSON.stringify({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string) => JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } });

/** tools 每次取：设备、网关状态变了，工具表可以跟着变。 */
export function createMcpServer(opts: { name: string; version: string; instructions: string; tools: () => McpTool[] }) {
  return {
    /** 处理一行；要回话时返回回话那一行，通知返回 null。who 是这条连接，握手时把客户端的名字记在上面。 */
    async handle(line: string, who: McpClient = {}): Promise<string | null> {
      let msg: { id?: Id; method?: unknown; params?: any };
      try {
        msg = JSON.parse(line);
      } catch {
        return fail(null, -32700, "不是合法的 JSON");
      }
      if (!msg || typeof msg !== "object" || typeof msg.method !== "string") return msg && "id" in msg ? fail(msg.id ?? null, -32600, "不是请求") : null;
      // 没有 id 的是通知（notifications/initialized、notifications/cancelled），不回话
      if (!("id" in msg) || msg.id === undefined) return null;
      const id = msg.id;
      switch (msg.method) {
        case "initialize": {
          const asked = msg.params?.protocolVersion;
          const name = msg.params?.clientInfo?.name;
          if (typeof name === "string" && name) who.client = name.slice(0, 40);
          return reply(id, {
            protocolVersion: typeof asked === "string" && KNOWN_VERSIONS.has(asked) ? asked : LATEST,
            capabilities: { tools: {} },
            serverInfo: { name: opts.name, version: opts.version },
            instructions: opts.instructions,
          });
        }
        case "ping":
          return reply(id, {});
        case "tools/list":
          return reply(id, { tools: opts.tools().map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) });
        case "tools/call": {
          const tool = opts.tools().find((t) => t.name === msg.params?.name);
          if (!tool) return fail(id, -32602, `没有这个工具：${String(msg.params?.name)}`);
          const args = msg.params?.arguments;
          try {
            return reply(id, { content: await tool.run(args && typeof args === "object" ? args : {}, who) });
          } catch (e) {
            return reply(id, { content: [{ type: "text", text: (e as Error).message }], isError: true });
          }
        }
        default:
          return fail(id, -32601, `不支持的方法：${msg.method}`);
      }
    },
  };
}
