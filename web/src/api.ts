import type { AdminChannelBundle, AdminRunRecord, DashboardData, ManualCut, ManualCutInput, ScheduleEntry, ScheduleEntryInput, SourceAnalysis } from "./types";

const API_BASE = "/api/admin";

export async function listChannels(adminToken: string): Promise<AdminChannelBundle[]> {
  return request<AdminChannelBundle[]>(adminToken, "/channels");
}

export async function saveChannel(adminToken: string, channelId: string, payload: Omit<AdminChannelBundle, "channel"> & { channel: AdminChannelBundle["channel"] }): Promise<void> {
  await request(adminToken, `/channels/${encodeURIComponent(channelId)}`, {
    method: "PUT",
    body: JSON.stringify({
      slug: payload.channel.slug,
      name: payload.channel.name,
      description: payload.channel.description,
      status: payload.channel.status,
      logoPath: payload.channel.logoPath,
      watermarkText: payload.channel.watermarkText,
      channelType: payload.channel.channelType,
      approvalMode: payload.channel.approvalMode,
      profile: payload.profile,
      focuses: payload.focuses,
      sources: payload.sources,
      publishingAccounts: payload.publishingAccounts,
    }),
  });
}

export async function deleteChannel(adminToken: string, channelId: string): Promise<void> {
  await request(adminToken, `/channels/${encodeURIComponent(channelId)}`, { method: "DELETE" });
}

export async function testChannel(adminToken: string, channelId: string): Promise<void> {
  await request(adminToken, `/channels/${encodeURIComponent(channelId)}/test-connection`, { method: "POST" });
}

export async function startManagedRun(adminToken: string, channelId: string): Promise<{ runId: string; status: string }> {
  return request(adminToken, `/channels/${encodeURIComponent(channelId)}/runs`, { method: "POST" });
}

export async function listRuns(adminToken: string, channelId?: string, offset = 0, limit = 20): Promise<AdminRunRecord[]> {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (channelId) query.set("channelId", channelId);
  const suffix = `/runs?${query.toString()}`;
  return request<AdminRunRecord[]>(adminToken, suffix);
}

// Mounted outside /api/admin: it accepts a query-string token so the link
// shared via Telegram works without an Authorization header.
export async function fetchDashboardData(adminToken: string): Promise<DashboardData> {
  const res = await fetch("/api/dashboard/data", { headers: { Authorization: `Bearer ${adminToken}` } });
  if (!res.ok) throw new Error((await res.text()) || `Request failed: ${res.status}`);
  return res.json() as Promise<DashboardData>;
}

async function request<T>(adminToken: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(errorText || `Request failed: ${res.status}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

// ─── Cortes manuais, agenda e análise do vídeo-fonte ──────────────────────────
export async function listCuts(adminToken: string, channelId: string): Promise<ManualCut[]> {
  return request<ManualCut[]>(adminToken, `/channels/${encodeURIComponent(channelId)}/cuts`);
}

export async function createCut(adminToken: string, channelId: string, input: ManualCutInput): Promise<{ id: string }> {
  return request<{ id: string }>(adminToken, `/channels/${encodeURIComponent(channelId)}/cuts`, { method: "POST", body: JSON.stringify(input) });
}

export async function deleteCut(adminToken: string, channelId: string, cutId: string): Promise<void> {
  await request(adminToken, `/channels/${encodeURIComponent(channelId)}/cuts/${encodeURIComponent(cutId)}`, { method: "DELETE" });
}

export async function listSchedule(adminToken: string, channelId: string): Promise<ScheduleEntry[]> {
  return request<ScheduleEntry[]>(adminToken, `/channels/${encodeURIComponent(channelId)}/schedule`);
}

export async function createScheduleEntry(adminToken: string, channelId: string, input: ScheduleEntryInput): Promise<{ id: string }> {
  return request<{ id: string }>(adminToken, `/channels/${encodeURIComponent(channelId)}/schedule`, { method: "POST", body: JSON.stringify(input) });
}

export async function deleteScheduleEntry(adminToken: string, channelId: string, entryId: string): Promise<void> {
  await request(adminToken, `/channels/${encodeURIComponent(channelId)}/schedule/${encodeURIComponent(entryId)}`, { method: "DELETE" });
}

export async function getSourceAnalysis(adminToken: string, channelId: string, sourceVideoId: string): Promise<SourceAnalysis> {
  return request<SourceAnalysis>(adminToken, `/channels/${encodeURIComponent(channelId)}/analysis/${encodeURIComponent(sourceVideoId)}`);
}
