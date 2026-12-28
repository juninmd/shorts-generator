import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askOpencode, buildAgentEnv, buildOpencodeConfig } from "../../../src/core/opencode/opencode-writer.js";

const config = { aiModel: "cloud/auto", litellmApiKey: "script-key", litellmBaseUrl: "http://llm/v1" };
type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { code: number } };

/** A fake agent on real streams: `on` answers each message the client sends. */
function agent(on: (message: Message, send: (m: object | string) => void, child: EventEmitter) => void) {
  const received: Message[] = [];
  let cwd = "";
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn() });
  const send = (m: object | string) => child.stdout.write(`${typeof m === "string" ? m : JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  child.stdin.on("data", (data: Buffer) => {
    for (const line of data.toString().trim().split("\n")) {
      const message = JSON.parse(line) as Message;
      received.push(message);
      on(message, send, child);
    }
  });
  const spawn = vi.fn((_bin: string, _args: string[], options: { cwd: string }) => { cwd = options.cwd; return child; });
  return { child, received, spawn: spawn as never, spawned: spawn, cwd: () => cwd };
}
const chunk = (text: string) => ({ method: "session/update", params: { sessionId: "s", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } } } });
const polite = (reply: (send: (m: object | string) => void, child: EventEmitter) => void) =>
  agent((message, send, child) => {
    if (message.method === "initialize") send({ id: message.id, result: { protocolVersion: 1 } });
    if (message.method === "session/new") send({ id: message.id, result: { sessionId: "s" } });
    if (message.method === "session/prompt") reply((m) => send(m === "end" ? { id: message.id, result: { stopReason: "end_turn" } } : m), child);
  });

afterEach(() => vi.unstubAllEnvs());

describe("agent sandbox", () => {
  it("gets the model key and nothing else from our environment", () => {
    const env = buildAgentEnv(config, "/h", { PATH: "/bin", TELEGRAM_BOT_TOKEN: "x", DATABASE_URL: "y", CONTROL_PLANE_ENCRYPTION_KEY: "z", HTTPS_PROXY: "p" });
    expect(Object.keys(env).sort()).toEqual([
      "HOME", "OPENCODE_CONFIG_CONTENT", "OPENCODE_DISABLE_AUTOUPDATE", "OPENCODE_DISABLE_MODELS_FETCH", "PATH", "SCRIPT_LLM_KEY", "UV_USE_IO_URING",
    ]);
    expect(env.OPENCODE_CONFIG_CONTENT).not.toContain("script-key");
  });

  it("denies every tool but our own skills, for the default and for the script agent", () => {
    const settings = buildOpencodeConfig(config) as { permission: object; agent: Record<string, { permission: object }>; enabled_providers: string[] };
    for (const permission of [settings.permission, settings.agent.roteirista!.permission]) {
      expect(permission).toEqual({ "*": "deny", skill: { "*": "deny", "shorts-*": "allow" } });
    }
    expect(settings.enabled_providers).toEqual(["litellm"]);
  });
});

describe("askOpencode", () => {
  it("joins the streamed text, offers no file or terminal access and cleans up", async () => {
    let skills = false;
    const fake = polite((send) => {
      skills = fs.existsSync(path.join(fake.cwd(), ".opencode/skills/shorts-script-writer/SKILL.md"));
      send(chunk("{\"a\":"));
      send({ method: "session/update", params: { sessionId: "s", update: { sessionUpdate: "tool_call" } } });
      send(" ");
      send({ id: 99, result: {} });
      send(chunk("1}"));
      send("end");
    });
    expect(await askOpencode("escreva", config, fake.spawn)).toBe("{\"a\":1}");
    expect(skills).toBe(true);
    expect(fake.received[0]!.params).toMatchObject({ clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
    expect(fake.child.kill).toHaveBeenCalledWith("SIGKILL");
    expect(fs.existsSync(fake.cwd())).toBe(false);
    expect(fake.spawned).toHaveBeenCalledWith("opencode", ["acp", "--pure"], expect.anything());
  });

  it("refuses permission requests and any method it does not offer", async () => {
    const fake = polite((send) => {
      send({ id: 7, method: "session/request_permission", params: {} });
      send({ id: 8, method: "fs/read_text_file", params: { path: "/etc/passwd" } });
      setTimeout(() => send("end"), 5);
    });
    await askOpencode("p", config, fake.spawn);
    expect(fake.received.find((r) => r.id === 7 && r.result)!.result).toEqual({ outcome: { outcome: "cancelled" } });
    expect(fake.received.find((r) => r.id === 8 && r.error)!.error!.code).toBe(-32601);
  });

  it.each([
    ["the agent reports an error", (send: (m: object | string) => void) => send({ id: 3, error: { message: "model offline" } }), "model offline"],
    ["the agent dies", (_: unknown, child: EventEmitter) => child.emit("exit", 1), "código 1"],
    ["the binary is missing", (_: unknown, child: EventEmitter) => child.emit("error", new Error("ENOENT")), "ENOENT"],
    ["the output is not ACP", (send: (m: object | string) => void) => send("Segmentation fault"), "inválida"],
    ["the reply never ends", (send: (m: object | string) => void) => send(chunk("x".repeat(200_001))), "grande demais"],
  ])("fails, so the caller can fall back, when %s", async (_, reply, message) => {
    const fake = polite(reply as never);
    await expect(askOpencode("p", config, fake.spawn)).rejects.toThrow(message);
    expect(fake.child.kill).toHaveBeenCalled();
  });

  it("kills an agent that hangs, and tolerates a write to a dead one", async () => {
    vi.stubEnv("OPENCODE_TIMEOUT_MS", "30");
    vi.stubEnv("OPENCODE_BIN", "/opt/opencode");
    const fake = agent((_m, _s, child) => { (child as unknown as { stdin: PassThrough }).stdin.emit("error", new Error("EPIPE")); });
    await expect(askOpencode("p", config, fake.spawn)).rejects.toThrow("0.03s");
    expect(fake.child.kill).toHaveBeenCalledWith("SIGKILL");
    expect(fake.spawned.mock.calls[0]![0]).toBe("/opt/opencode");
  });
});
