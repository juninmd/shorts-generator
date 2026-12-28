import type { ApprovalMode } from "../channel-domain.js";
import type { YoutubeUploadOptions } from "../youtube-snippet.js";

/** Who made the video: our own generators, or a cut/quiz flow that normally publishes by itself. */
export type VideoOrigin = "generated" | "automatic";

/** A finished video plus everything needed to publish it later, without the process that made it. */
export interface GeneratedVideo {
  readonly channelId: string;
  readonly channelName?: string;
  /** Generator that made it (`dev`, `achados`, `game`, `bible`, `cuts`, `quiz`). */
  readonly flow: string;
  readonly videoPath: string;
  readonly durationSec: number;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly commentText: string;
  readonly upload?: YoutubeUploadOptions;
  /** Shown on the approval card (silent narration, missing footage…). */
  readonly warnings?: readonly string[];
  /** Arguments of `generate:channel` that make another take; without it there is no "Refazer" button. */
  readonly redo?: readonly string[];
  /** YouTube may already have it: the card asks what happened instead of offering a plain "Publicar". */
  readonly unconfirmed?: boolean;
}

export type ApprovalStatus =
  | "queued" | "pending" | "publishing" | "unconfirmed" | "published" | "rejected" | "redo" | "redoing" | "redone" | "expired";

export interface ApprovalRecord {
  readonly id: string;
  readonly status: ApprovalStatus;
  readonly video: GeneratedVideo;
  readonly youtubeUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Commands older than the approval modes: they already approve from a group and never used up a slot of the cuts. */
export const isLegacyFlow = (flow: string | undefined): boolean => flow === "bible" || flow === "animated";

/** State of a video whose card is in the chat. */
export const waitingStatus = (video: GeneratedVideo): ApprovalStatus => (video.unconfirmed ? "unconfirmed" : "pending");

/** `default` keeps cut/quiz channels automatic and sends generated videos to approval. */
export function needsApproval(mode: ApprovalMode | undefined, origin: VideoOrigin): boolean {
  if (mode === "manual") return true;
  if (mode === "auto") return false;
  return origin === "generated";
}
