import type { ChannelType } from "../types";

export const CHANNEL_TYPES = ["cuts", "quiz", "generated"] as const satisfies readonly ChannelType[];
export const TYPE_LABELS: Record<ChannelType, string> = { cuts: "Cortes", quiz: "Quiz", generated: "Gerado" };
