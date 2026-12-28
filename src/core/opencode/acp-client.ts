import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { z } from "zod";

const MessageSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string().optional(),
  params: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional(),
});
const ChunkSchema = z.object({
  update: z.object({ sessionUpdate: z.literal("agent_message_chunk"), content: z.object({ type: z.literal("text"), text: z.string() }) }),
});
const SessionSchema = z.object({ sessionId: z.string() });
const MAX_REPLY_CHARS = 200_000;

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

/**
 * Minimal Agent Client Protocol client (JSON-RPC, one message per line) for one prompt.
 * It offers the agent no files and no terminal, and refuses every permission request.
 */
export class AcpClient {
  private nextId = 0;
  private buffer = "";
  private reply = "";
  private readonly pending = new Map<number, Pending>();

  constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => this.read(chunk));
    child.on("error", (error) => this.fail(error));
    child.on("exit", (code) => this.fail(new Error(`opencode encerrou (código ${code})`)));
    // A write to a dead process also raises here; the exit handler already reports it.
    child.stdin.on("error", () => {});
  }

  async ask(prompt: string, cwd: string): Promise<string> {
    await this.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    });
    const { sessionId } = SessionSchema.parse(await this.request("session/new", { cwd, mcpServers: [] }));
    await this.request("session/prompt", { sessionId, prompt: [{ type: "text", text: prompt }] });
    return this.reply;
  }

  private send(message: object): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  }

  private request(method: string, params: object): Promise<unknown> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }

  private fail(error: Error): void {
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }

  private read(chunk: string): void {
    this.buffer += chunk;
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop()!;
    for (const line of lines) if (line.trim()) this.handle(line);
  }

  private handle(line: string): void {
    let message: z.infer<typeof MessageSchema>;
    try {
      message = MessageSchema.parse(JSON.parse(line));
    } catch {
      return this.fail(new Error("opencode enviou uma mensagem ACP inválida"));
    }
    if (message.method) return this.fromAgent(message.method, message.id, message.params);
    const waiting = this.pending.get(Number(message.id));
    if (!waiting) return;
    this.pending.delete(Number(message.id));
    if (message.error) waiting.reject(new Error(`opencode: ${message.error.message}`));
    else waiting.resolve(message.result);
  }

  private fromAgent(method: string, id: number | string | undefined, params: unknown): void {
    if (method === "session/request_permission") return this.send({ id, result: { outcome: { outcome: "cancelled" } } });
    if (id !== undefined) return this.send({ id, error: { code: -32601, message: "Method not supported" } });
    const chunk = ChunkSchema.safeParse(params);
    if (!chunk.success) return;
    this.reply += chunk.data.update.content.text;
    if (this.reply.length > MAX_REPLY_CHARS) this.fail(new Error("Resposta do opencode grande demais"));
  }
}
