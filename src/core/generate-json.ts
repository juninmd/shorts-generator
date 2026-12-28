import { generateText, type LanguageModel } from "ai";
import type { ZodType } from "zod";
import { recordUsage } from "./llm-usage.js";
import { logger } from "./logger.js";

// litellm-proxied models (llama/gemma) don't honor OpenAI structured-output
// (response_format json_schema), so generateObject fails to parse their reply.
// They DO emit clean JSON when asked in plain text — so we drive generateText
// and parse/validate ourselves. Model-agnostic and gateway-agnostic.
const JSON_INSTRUCTION =
  "\n\nResponda EXCLUSIVAMENTE com um único JSON válido, sem markdown e sem ```," +
  " seguindo exatamente o formato pedido. Nada de texto antes ou depois do JSON.";

/** Extract the first complete JSON object/array via bracket matching (string-aware). */
export function extractJson(text: string): string | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.search(/[[{]/);
  if (start === -1) return null;
  const open = cleaned[start];
  const close = open === "[" ? "]" : "}";
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (esc) { esc = false; continue; }
    if (c === "\\") { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === open) depth++;
    else if (c === close && --depth === 0) return cleaned.slice(start, i + 1);
  }
  return null;
}

export interface GenerateJsonOptions {
  model: LanguageModel;
  schema: ZodType;
  prompt: string;
  system?: string;
  temperature?: number;
  abortSignal?: AbortSignal;
  maxRetries?: number;
  maxOutputTokens?: number;
  /** Hard wall-clock cap per attempt; a stalled connection is aborted and retried. */
  attemptTimeoutMs?: number;
}

const MAX_REASONS = 12;
/** A longer reply is not sent back: repeating it would cost more than a fresh start. */
const MAX_REPLY_CHARS = 8000;

/** A reply that broke the rules, with what the model needs to know to fix it. */
class RejectedReplyError extends Error {
  constructor(problem: string, readonly reasons: string[], readonly reply: string) {
    super(problem);
  }
}

function parseReply(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new RejectedReplyError(`Invalid JSON: ${error}`, [`JSON inválido: ${error}`], raw);
  }
}

/** Without the reasons a retry repeats the same mistake until the attempts run out. */
function correction(error: RejectedReplyError | undefined): string {
  if (!error) return "";
  const reasons = `Sua resposta anterior foi recusada. Corrija TODOS os pontos abaixo e mantenha o que já estava certo:\n${error.reasons.slice(0, MAX_REASONS).map((reason) => `- ${reason}`).join("\n")}`;
  return error.reply.length > MAX_REPLY_CHARS ? `\n\n${reasons}` : `\n\n${reasons}\nResposta anterior:\n${error.reply}`;
}

/** One generateText call bounded by its own timeout, then parse + validate. */
async function attempt<T>(opts: GenerateJsonOptions, timeoutMs: number, attemptIndex: number, refused?: RejectedReplyError): Promise<T> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  opts.abortSignal?.addEventListener("abort", onExternalAbort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A stalled litellm connection does NOT reliably reject on AbortSignal, so we
  // race the request against an independent timeout that rejects on its own.
  // Whichever settles first wins; a still-dangling request is left to die.
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`generateText timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  // litellm caches by prompt+model, so a retry with the identical prompt just
  // replays a bad/empty cached response. Vary the prompt on retries to miss the
  // cache and let the router pick a different backend.
  const cacheBust = attemptIndex > 0 ? `\n\n<!-- retry ${attemptIndex} ${Date.now()} -->` : "";
  try {
    const generation = generateText({
      model: opts.model,
      system: opts.system,
      temperature: opts.temperature,
      maxOutputTokens: opts.maxOutputTokens,
      maxRetries: 0,
      abortSignal: controller.signal,
      prompt: opts.prompt + correction(refused) + JSON_INSTRUCTION + cacheBust,
    });
    const { text, usage } = await Promise.race([generation, timeout]);
    recordUsage(usage);
    const raw = extractJson(text);
    if (!raw) throw new RejectedReplyError(`No JSON found in model output: ${text.slice(0, 200)}`, ["a resposta não trouxe um JSON completo"], text);
    const parsed = opts.schema.safeParse(parseReply(raw));
    if (!parsed.success) {
      const reasons = parsed.error.issues.map((issue) => [issue.path.join("."), issue.message].filter(Boolean).join(": "));
      throw new RejectedReplyError(`JSON did not match schema: ${reasons.join("; ")}`, reasons, raw);
    }
    return parsed.data as T;
  } finally {
    clearTimeout(timer);
    opts.abortSignal?.removeEventListener("abort", onExternalAbort);
  }
}

/**
 * generateObject replacement for models that don't honor structured output.
 * Drives generateText and parses/validates the JSON ourselves, retrying with a
 * fresh per-attempt timeout so a stalled litellm connection can't hang forever.
 */
export async function generateJsonObject<T>(opts: GenerateJsonOptions): Promise<T> {
  const maxRetries = opts.maxRetries ?? 2;
  const timeoutMs = opts.attemptTimeoutMs ?? 90_000;
  let lastError: unknown;
  let refused: RejectedReplyError | undefined;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      return await attempt<T>(opts, timeoutMs, i, refused);
    } catch (error) {
      lastError = error;
      if (error instanceof RejectedReplyError) refused = error;
      if (opts.abortSignal?.aborted) throw error;
      logger.warn({ attempt: i + 1, of: maxRetries + 1, reason: String(error).slice(0, 500) }, error instanceof RejectedReplyError ? "LLM reply refused" : "LLM call failed");
    }
  }
  throw lastError;
}
