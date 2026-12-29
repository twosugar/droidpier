import { test } from "node:test";
import assert from "node:assert/strict";
import { clientLabel, createMcpServer, type McpClient, type McpTool } from "../src/mcp.ts";

const echo: McpTool = {
  name: "echo",
  description: "原样返回",
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  run: async (args) => [{ type: "text", text: String(args.text) }],
};
const boom: McpTool = {
  name: "boom",
  description: "总是失败",
  inputSchema: { type: "object", properties: {} },
  run: async () => {
    throw new Error("设备没连上");
  },
};
const server = () => createMcpServer({ name: "droidpier", version: "1.2.3", instructions: "说明", tools: () => [echo, boom] });
const call = async (line: string) => {
  const out = await server().handle(line);
  return out === null ? null : JSON.parse(out);
};

test("initialize：回协议版本、工具能力、名字和说明；客户端要的版本认识就用它的", async () => {
  const r = await call(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "c", version: "1" } } }));
  assert.deepEqual(r, {
    jsonrpc: "2.0",
    id: 1,
    result: { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "droidpier", version: "1.2.3" }, instructions: "说明" },
  });
  const unknown = await call(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } }));
  assert.equal(unknown.result.protocolVersion, "2025-06-18");
});

test("tools/list 列出每个工具的名字、说明和参数格式", async () => {
  const r = await call(JSON.stringify({ jsonrpc: "2.0", id: "a", method: "tools/list" }));
  assert.deepEqual(r.result.tools.map((t: { name: string }) => t.name), ["echo", "boom"]);
  assert.deepEqual(r.result.tools[0], { name: "echo", description: "原样返回", inputSchema: echo.inputSchema });
});

test("tools/call：成功给 content；工具抛错时 isError 带原因，不算协议错误；不认识的工具是协议错误", async () => {
  const ok = await call(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { text: "hi" } } }));
  assert.deepEqual(ok.result, { content: [{ type: "text", text: "hi" }] });
  const bad = await call(JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "boom", arguments: {} } }));
  assert.deepEqual(bad.result, { content: [{ type: "text", text: "设备没连上" }], isError: true });
  const none = await call(JSON.stringify({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "nope" } }));
  assert.equal(none.error.code, -32602);
});

test("握手时记下客户端的名字，之后这条连接调工具时带着它；页面上标的是「客户端 · 目录名」", async () => {
  const seen: McpClient[] = [];
  const who: McpTool = { name: "who", description: "", inputSchema: { type: "object", properties: {} }, run: async (_a, w) => (seen.push(w), []) };
  const srv = createMcpServer({ name: "droidpier", version: "1", instructions: "", tools: () => [who] });
  const conn: McpClient = { dir: "/Users/me/work/my-app" };
  await srv.handle(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "claude-code", version: "2" } } }), conn);
  await srv.handle(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "who" } }), conn);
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

test("通知不回话；ping 回空结果；不认识的方法 -32601；不是 JSON -32700", async () => {
  assert.equal(await call(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })), null);
  assert.deepEqual((await call(JSON.stringify({ jsonrpc: "2.0", id: 6, method: "ping" }))).result, {});
  assert.equal((await call(JSON.stringify({ jsonrpc: "2.0", id: 7, method: "resources/list" }))).error.code, -32601);
  const parse = await call("{oops");
  assert.equal(parse.error.code, -32700);
  assert.equal(parse.id, null);
});
