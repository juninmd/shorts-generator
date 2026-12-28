import type { PipelineConfig } from "../../types.js";
import type { GeneratedVideo } from "../approval/approval-types.js";
import type { ContentHistory } from "./content-history.js";
import type { ScriptWriter } from "./script-writer.js";

export interface FlowContext {
  readonly config: PipelineConfig;
  readonly history: ContentHistory;
  readonly write: ScriptWriter;
  readonly now: Date;
  /** Forces one of the flow's formats instead of the rotation. */
  readonly format?: string;
  /** Forces the subject (repository, product id, episode id); used by "Refazer". */
  readonly topic?: string;
}

/** What a flow hands back: the video, and the subject to remember so it is not repeated. */
export interface FlowResult {
  readonly video: Omit<GeneratedVideo, "channelId" | "channelName" | "flow" | "redo">;
  readonly format: string;
  readonly topic: string;
}

export interface Flow {
  readonly name: "dev" | "achados" | "game";
  /** Hours without a video before the owner is warned; follows the flow's schedule. */
  readonly idleAfterHours: number;
  /** Subjects come in order (episodes), so one that was never delivered must be made again, not skipped. */
  readonly ordered?: boolean;
  run(context: FlowContext): Promise<FlowResult>;
}

export const SILENT_WARNING = "Sem voz: a narração falhou e o vídeo está mudo";

/** Shorts above a minute are blocked worldwide by any Content ID claim, so the owner is told. */
export const lengthWarning = (durationSec: number): string[] =>
  durationSec > 60 ? [`Passou de 60 s (${durationSec.toFixed(0)} s)`] : [];
