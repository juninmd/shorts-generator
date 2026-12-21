import type { AdminChannelBundle } from "../types";

export function createEmptyBundle(): AdminChannelBundle {
  const now = new Date().toISOString();
  return {
    channel: { id: "", slug: "", name: "", description: "", status: "active", logoPath: null, watermarkText: "", channelType: "cuts", createdAt: now, updatedAt: now },
    profile: { channelId: "", videoLimit: 3, minShortDuration: 15, maxShortDuration: 59, targetShorts: 3, videoQuery: null, sortByViews: false, aiProvider: "ollama", aiModel: "cloud/auto" },
    focuses: [], sources: [], publishingAccounts: [],
  };
}
export const ch = (d: AdminChannelBundle, p: Partial<AdminChannelBundle["channel"]>): AdminChannelBundle => ({ ...d, channel: { ...d.channel, ...p } });
export const pr = (d: AdminChannelBundle, p: Partial<AdminChannelBundle["profile"]>): AdminChannelBundle => ({ ...d, profile: { ...d.profile, ...p } });

// ─── Setup checklist ─────────────────────────────────────────────────────────
