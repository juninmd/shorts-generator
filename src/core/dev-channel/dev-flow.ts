import path from "node:path";
import { runAnimatedPipeline } from "../animated/animated-pipeline.js";
import {
  AnimatedScriptSchema, buildAnimatedPrompt, fetchFeedEntries, scriptToBook, styleForDate, type AnimatedScript,
} from "../animated/animated-topic.js";
import { resolveNarrationConfig } from "../animated/narration.js";
import type { ComicShortResult } from "../comic/comic-types.js";
import { similarTitle, type HistoryItem } from "../generated/content-history.js";
import { lengthWarning, SILENT_WARNING, type Flow, type FlowContext, type FlowResult } from "../generated/flow-types.js";
import { musicFor } from "../generated/music-beds.js";
import { slugify } from "../generated/pick.js";
import { countWords, hasUrl, unknownNumbers } from "../generated/scene-script.js";
import { logger } from "../logger.js";
import { buildDevVideo } from "./dev-copy.js";
import { buildToolSubject } from "./dev-prompts.js";
import { renderRepoShort } from "./repo-short.js";
import { findRepo, type RepoDossier } from "./repo-source.js";

export const DEV_FORMATS = ["practice", "repo", "tool"] as const;
export type DevFormat = (typeof DEV_FORMATS)[number];

/** The format unused for the longest time comes next, so a failed day never breaks the rotation. */
export function formatsByAge(history: readonly HistoryItem[]): DevFormat[] {
  const age = (format: DevFormat) => {
    const index = history.findIndex((item) => item.flow === `dev:${format}`);
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  return [...DEV_FORMATS].sort((a, b) => (age(b) === age(a) ? 0 : age(b) - age(a)));
}

/** Something has to move about every 3 seconds, or the drawing looks frozen and people swipe away. */
const WORDS_PER_BEAT = 9;
const beatsFor = (narration: string) => Math.min(6, Math.ceil(countWords(narration) / WORDS_PER_BEAT));
const PACE = `Ritmo: um beat a cada ${WORDS_PER_BEAT} palavras da narração, espalhados do começo ao fim do capítulo (troque pose, face ou prop).
Nunca escreva link, domínio, @perfil nem "curl ... | sh", nem dentro dos objetos (terminal, checklist, label).`;

/** The animated schema plus the honesty and originality rules of this channel. */
export function devAnimatedSchema(history: readonly HistoryItem[], facts?: string) {
  return AnimatedScriptSchema.superRefine((script, ctx) => {
    const onScreen = script.chapters.flatMap((c) => c.beats.flatMap((b) => [...(b.lines ?? []), ...(b.items ?? []), b.label ?? "", b.title ?? ""]));
    const text = [script.title, ...script.chapters.flatMap((c) => [c.heading, c.narration])].join("\n");
    const repeated = similarTitle(script.title, history);
    if (repeated) ctx.addIssue({ code: "custom", message: `título parecido demais com "${repeated}"` });
    if (hasUrl([text, ...onScreen].join("\n"))) ctx.addIssue({ code: "custom", message: "não escreva links" });
    script.chapters.forEach((c, i) => {
      if (c.beats.length < beatsFor(c.narration)) ctx.addIssue({ code: "custom", message: `capítulo ${i + 1} fica parado: use ${beatsFor(c.narration)} beats` });
    });
    const invented = facts ? unknownNumbers(text, facts) : [];
    if (invented.length > 0) ctx.addIssue({ code: "custom", message: `números que não estão nos fatos: ${invented.join(", ")}` });
  });
}

async function animatedVideo(ctx: FlowContext, history: HistoryItem[], dossier?: RepoDossier): Promise<{ script: AnimatedScript; result: ComicShortResult }> {
  const entries = dossier ? [] : await fetchFeedEntries().catch((error) => {
    logger.warn({ error: error instanceof Error ? error.message : String(error) }, "evo-agent feed indisponível");
    return [];
  });
  const recent = history.slice(0, 12).map((item) => `- ${item.title}`).join("\n");
  const prompt = buildAnimatedPrompt(entries, ctx.now.toLocaleDateString("pt-BR"), dossier && buildToolSubject(dossier));
  const { script, engine } = await ctx.write<AnimatedScript>({
    schema: devAnimatedSchema(history, dossier?.facts),
    prompt: recent ? `${prompt}\n${PACE}\nTítulos recentes do canal (não repita a ideia nem a fórmula):\n${recent}` : `${prompt}\n${PACE}`,
  });
  logger.info({ title: script.title, engine }, "Dev script ready");
  const id = `dev-${slugify(script.title).slice(0, 36)}-${ctx.now.toISOString().slice(0, 10)}`;
  const result = await runAnimatedPipeline({ ...scriptToBook(script, id, styleForDate(ctx.now)), tall: true }, {
    outputDir: ctx.config.outputDir,
    verticalWidth: ctx.config.verticalWidth,
    verticalHeight: ctx.config.verticalHeight,
    narration: resolveNarrationConfig(process.env),
    watermarkText: ctx.config.watermarkText,
    musicPath: await musicFor(id, ["bright", "open", "calm"], path.join(ctx.config.outputDir, "music")),
  });
  return { script, result };
}

async function makeVideo(ctx: FlowContext, format: DevFormat, history: HistoryItem[]): Promise<FlowResult> {
  const used = new Set(history.filter((h) => h.flow !== "dev:practice").map((h) => h.key));
  const dossier = format === "practice" ? undefined
    : await findRepo(format, used, { now: ctx.now, only: ctx.topic, token: process.env.GITHUB_TOKEN || undefined });
  const { title, hashtags, narration, question, result, warnings } = format === "repo"
    ? await renderRepoShort(ctx, history, dossier!)
    : await animatedVideo(ctx, history, dossier).then(({ script, result }) => ({
      title: script.title, hashtags: script.hashtags, narration: script.chapters.map((c) => c.narration), question: undefined, result, warnings: [],
    }));
  return {
    format,
    topic: dossier?.repo.fullName.toLowerCase() ?? slugify(title),
    video: {
      ...buildDevVideo({ title, hashtags, narration, question, repo: dossier?.repo }),
      videoPath: result.outputPath,
      durationSec: result.durationSec,
      warnings: [...(result.silent ? [SILENT_WARNING] : []), ...warnings, ...lengthWarning(result.durationSec)],
    },
  };
}

export const devFlow: Flow = {
  name: "dev",
  idleAfterHours: 26,
  async run(ctx: FlowContext): Promise<FlowResult> {
    const history = await ctx.history.recent();
    const forced = DEV_FORMATS.find((f) => f === ctx.format);
    const [first, ...others] = forced ? [forced] : formatsByAge(history);
    let attempt = makeVideo(ctx, first!, history);
    // A format that cannot be made (no new repository) would otherwise be picked again every day.
    for (const format of others) {
      attempt = attempt.catch((error) => {
        logger.warn({ next: format, error: error instanceof Error ? error.message : String(error) }, "Dev format failed; trying the next one");
        return makeVideo(ctx, format, history);
      });
    }
    return attempt;
  },
};
