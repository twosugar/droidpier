import { test } from "node:test";
import assert from "node:assert/strict";
import { clientLabel, createMcpServer, type McpClient, type McpTool } from "../src/mcp.ts";

const echo: McpTool = {
  name: "echo",
  description: "原样返回",
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  annotations: { readOnlyHint: true },
  run: async (args) => [{ type: "text", text: String(args.text) }],
};
const boom: McpTool = {
  name: "boom",
  description: "总是失败",
  inputSchema: { type: "object", properties: {} },
  annotations: {},
  run: async () => {
    throw new Error("设备没连上");
  },
};
const server = () => createMcpServer({ name: "droidpier", version: "1.2.3", instructions: "说明", tools: () => [echo, boom] });
const call = async (line: string) => {
  const out = await server().handle(line);
  return out === null ? null : JSON.parse(out);
};
const VERSION = "io.modelcontextprotocol/protocolVersion";
const CAPS = "io.modelcontextprotocol/clientCapabilities";
const CLIENT = "io.modelcontextprotocol/clientInfo";
/** 一条带齐 _meta 的请求。 */
const request = (id: unknown, method: string, params: object = {}, meta: object = {}) =>
  JSON.stringify({ jsonrpc: "2.0", id, method, params: { ...params, _meta: { [VERSION]: "2026-07-28", [CAPS]: {}, ...meta } } });
const serverMeta = { "io.modelcontextprotocol/serverInfo": { name: "droidpier", version: "1.2.3" } };

test("server/discover：给出支持的协议版本、工具能力、名字、说明和缓存时间", async () => {
  assert.deepEqual(await call(request(1, "server/discover")), {
    jsonrpc: "2.0",
    id: 1,
    result: { resultType: "complete", supportedVersions: ["2026-07-28"], capabilities: { tools: {} }, instructions: "说明", ttlMs: 300_000, cacheScope: "public", _meta: serverMeta },
  });
});

test("协议版本不对、旧版的握手：-32022 并列出支持的版本；_meta 缺必填的字段：-32602", async () => {
  const other = await call(request(1, "tools/list", {}, { [VERSION]: "2099-01-01" }));
  assert.equal(other.error.code, -32022);
  assert.deepEqual(other.error.data, { supported: ["2026-07-28"], requested: "2099-01-01" });
  const old = await call(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "c", version: "1" } } }));
  assert.equal(old.error.code, -32022);
  assert.deepEqual(old.error.data, { supported: ["2026-07-28"], requested: "2025-11-25" });
  assert.match(old.error.message, /2026-07-28/);
  // 网关更新前就开着的旧会话：握过手，之后的请求不带 _meta
  const bare = await call(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { text: "hi" } } }));
  assert.equal(bare.error.code, -32602);
  assert.match(bare.error.message, /重开/);
  assert.equal((await call(JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/list" }))).error.code, -32602);
  assert.equal((await call(request(5, "tools/list", {}, { [CAPS]: undefined }))).error.code, -32602);
});

test("tools/list 列出每个工具的名字、说明、参数格式和会不会改东西，带缓存时间", async () => {
  const r = await call(request("a", "tools/list"));
  assert.deepEqual(r.result.tools.map((t: { name: string }) => t.name), ["echo", "boom"]);
  assert.deepEqual(r.result.tools[0], { name: "echo", description: "原样返回", inputSchema: echo.inputSchema, annotations: { readOnlyHint: true } });
  assert.deepEqual([r.result.resultType, r.result.ttlMs, r.result.cacheScope], ["complete", 300_000, "public"]);
});

test("tools/call：成功给 content；工具抛错时 isError 带原因，不算协议错误；不认识的工具是协议错误", async () => {
  const ok = await call(request(3, "tools/call", { name: "echo", arguments: { text: "hi" } }));
  assert.deepEqual(ok.result, { resultType: "complete", content: [{ type: "text", text: "hi" }], _meta: serverMeta });
  const bad = await call(request(4, "tools/call", { name: "boom", arguments: {} }));
  assert.deepEqual(bad.result, { resultType: "complete", content: [{ type: "text", text: "设备没连上" }], isError: true, _meta: serverMeta });
  const none = await call(request(5, "tools/call", { name: "nope" }));
  assert.equal(none.error.code, -32602);
});

test("取消了的工具调用跑完也不回话；只影响那条连接上的那一个", async () => {
  const done: Array<() => void> = [];
  const slow: McpTool = { name: "slow", description: "", inputSchema: { type: "object", properties: {} }, annotations: {}, run: () => new Promise((r) => done.push(() => r([]))) };
  const srv = createMcpServer({ name: "droidpier", version: "1", instructions: "", tools: () => [slow] });
  const a: McpClient = {};
  const b: McpClient = {};
  const replies = [srv.handle(request(1, "tools/call", { name: "slow" }), a), srv.handle(request(2, "tools/call", { name: "slow" }), a), srv.handle(request(1, "tools/call", { name: "slow" }), b)];
  assert.equal(await srv.handle(JSON.stringify({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } }), a), null);
  for (const f of done) f();
  const [a1, a2, b1] = await Promise.all(replies);
  assert.equal(a1, null);
  assert.equal(JSON.parse(a2!).id, 2);
  assert.equal(JSON.parse(b1!).id, 1);
});

test("请求里报的客户端名字记在这条连接上；页面上标的是「客户端 · 目录名」", async () => {
  const seen: McpClient[] = [];
  const who: McpTool = { name: "who", description: "", inputSchema: { type: "object", properties: {} }, annotations: {}, run: async (_a, w) => (seen.push(w), []) };
  const srv = createMcpServer({ name: "droidpier", version: "1", instructions: "", tools: () => [who] });
  const conn: McpClient = { dir: "/Users/me/work/my-app" };
  await srv.handle(request(2, "tools/call", { name: "who" }, { [CLIENT]: { name: "claude-code", version: "2" } }), conn);
  assert.equal(seen[0], conn);
  assert.equal(clientLabel(conn), "claude-code · my-app");
  assert.equal(clientLabel({ client: "cursor" }), "cursor");
  assert.equal(clientLabel({}), "AI");
  // 认不出会话的目录不写：临时目录、家目录
  assert.equal(clientLabel({ client: "omp-coding-agent", dir: "/private/tmp" }), "omp-coding-agent");
  assert.equal(clientLabel({ client: "c", dir: "/var/folders/f3/x/T" }), "c");
  assert.equal(clientLabel({ client: "c", dir: "/Users/me" }, { home: "/Users/me" }), "c");
  assert.equal(clientLabel({ client: "c", dir: "/Users/me/tmp-app" }, { home: "/Users/me" }), "c · tmp-app");
  // 最近的操作跟在后面；过了整分钟写上几分钟
  assert.equal(clientLabel({ client: "c", dir: "/tmp", doing: 'tap "Wealth"' }), 'c · tap "Wealth"');
  assert.equal(clientLabel({ client: "c", doing: "screenshot" }, { idleMs: 59_000 }), "c · screenshot");
  assert.equal(clientLabel({ client: "c", doing: "screenshot" }, { idleMs: 185_000 }), "c · screenshot · 3m");
  // AI 说了在做什么：它排最前面，目录不写，客户端排最后（一行放不下时先被截掉）
  assert.equal(clientLabel({ client: "omp-coding-agent", dir: "/work/app", task: "查蚂蚁未关闭的工单", doing: 'tap "Wealth"' }, { idleMs: 60_000 }), '查蚂蚁未关闭的工单 · tap "Wealth" · 1m · omp-coding-agent');
  assert.equal(clientLabel({ task: "查文案" }), "查文案");
});

test("通知不回话；不认识的方法 -32601；id 不对 -32600；不是 JSON -32700", async () => {
  assert.equal(await call(JSON.stringify({ jsonrpc: "2.0", method: "notifications/whatever" })), null);
  assert.equal((await call(request(7, "resources/list"))).error.code, -32601);
  assert.equal((await call(request(null, "tools/list"))).error.code, -32600);
  const parse = await call("{oops");
  assert.equal(parse.error.code, -32700);
  assert.ok(!("id" in parse));
});
