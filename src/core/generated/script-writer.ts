import type { ZodType } from "zod";
import type { PipelineConfig } from "../../types.js";
import { createModel } from "../ai-provider.js";
import { extractJson, generateJsonObject } from "../generate-json.js";
import { logger } from "../logger.js";
import { askOpencode } from "../opencode/opencode-writer.js";

export interface ScriptRequest<T> {
  readonly schema: ZodType<T>;
  readonly prompt: string;
  readonly temperature?: number;
}

export type ScriptEngine = "litellm" | "opencode";
export type ScriptWriter = <T>(request: ScriptRequest<T>) => Promise<{ script: T; engine: ScriptEngine }>;

type LlmConfig = Pick<PipelineConfig, "aiModel" | "litellmApiKey" | "litellmBaseUrl">;

export function litellmWriter(config: LlmConfig): ScriptWriter {
  return async <T>({ schema, prompt, temperature }: ScriptRequest<T>) => ({
    script: await generateJsonObject<T>({
      model: createModel(config as PipelineConfig), schema, prompt, temperature: temperature ?? 0.7,
      attemptTimeoutMs: 180_000, maxRetries: 3,
    }),
    engine: "litellm" as const,
  });
}

/** The reply is held to the same schema; anything else counts as a failure. */
export function opencodeWriter(config: LlmConfig, ask = askOpencode): ScriptWriter {
  return async <T>({ schema, prompt }: ScriptRequest<T>) => {
    const reply = await ask(prompt, config);
    const raw = extractJson(reply);
    if (!raw) throw new Error("opencode não devolveu JSON");
    const parsed = schema.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new Error(`Roteiro do opencode inválido: ${parsed.error.message}`);
    return { script: parsed.data, engine: "opencode" as const };
  };
}

/** SCRIPT_ENGINE=opencode tries the agent first; any failure falls back to the plain LLM call. */
export function resolveScriptWriter(
  config: LlmConfig,
  env: NodeJS.ProcessEnv = process.env,
  engines = { litellm: litellmWriter(config), opencode: opencodeWriter(config) },
): ScriptWriter {
  if (env.SCRIPT_ENGINE !== "opencode") return engines.litellm;
  return async (request) => {
    try {
      return await engines.opencode(request);
    } catch (error) {
      logger.warn({ error: error instanceof Error ? error.message : String(error) }, "opencode script failed; using LiteLLM");
      return engines.litellm(request);
    }
  };
}
