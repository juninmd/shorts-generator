import { vi } from "vitest";
import * as AdminConsoleHook from "../hooks/useAdminConsole";

/** A saved quiz channel with one YouTube account, as the admin API returns it. */
export function quizChannel(overrides: Record<string, unknown> = {}) {
  return {
    channel: { id: "c1", name: "C1", slug: "c1", channelType: "quiz", status: "active", description: "", logoPath: null, watermarkText: "" },
    profile: { channelId: "c1", videoLimit: 3, minShortDuration: 15, maxShortDuration: 59, targetShorts: 1, videoQuery: null, sortByViews: false, aiProvider: "ollama", aiModel: "cloud/auto" },
    focuses: [],
    sources: [],
    publishingAccounts: [],
    ...overrides,
  };
}

/** Replaces useAdminConsole with plain mocks; returns them so tests can assert on calls. */
export function mockAdminConsole(overrides: Record<string, unknown> = {}) {
  const state = {
    adminToken: "tok",
    setAdminToken: vi.fn(),
    channels: [quizChannel()],
    runs: [],
    selectedChannelId: "",
    setSelectedChannelId: vi.fn(),
    error: null,
    isPending: false,
    save: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    test: vi.fn().mockResolvedValue(undefined),
    run: vi.fn().mockResolvedValue(undefined),
    refreshNow: vi.fn(),
    ...overrides,
  };
  vi.spyOn(AdminConsoleHook, "useAdminConsole").mockReturnValue(state as never);
  return state;
}
