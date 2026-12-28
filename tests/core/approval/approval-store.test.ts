import { describe, expect, it } from "vitest";
import { ApprovalStore } from "../../../src/core/approval/approval-store.js";
import { needsApproval } from "../../../src/core/approval/approval-types.js";
import { findIdleChannels, markIdleReported, recordChannelActivity } from "../../../src/core/approval/channel-activity.js";
import { DbContentHistory } from "../../../src/core/generated/content-history.js";
import { addChannel, testDb, video } from "./helpers.js";

describe("ApprovalStore", () => {
  it("keeps a waiting video across a server restart", async () => {
    const db = await testDb();
    const id = ApprovalStore.newId();
    expect(id.length).toBeLessThanOrEqual(12);
    await new ApprovalStore(db).create(id, video());
    const record = await new ApprovalStore(db).get(id);
    expect(record).toMatchObject({ id, status: "queued", youtubeUrl: null, video: { title: "Título <b>" } });
    expect(await new ApprovalStore(db).get("nope")).toBeNull();
  });

  it("lets only one of two clicks win, so a video is never published twice", async () => {
    const store = new ApprovalStore(await testDb());
    await store.create("a", video());
    await store.move("a", "queued", "pending");
    const wins = await Promise.all([store.move("a", "pending", "publishing"), store.move("a", "pending", "publishing")]);
    expect(wins.filter(Boolean)).toHaveLength(1);
    expect(await store.move("a", "publishing", "published", "https://y/1")).toBe(true);
    expect((await store.get("a"))!.youtubeUrl).toBe("https://y/1");
  });

  it("lists only rows that sat in the state long enough", async () => {
    let now = new Date("2026-12-01T00:00:00Z");
    const store = new ApprovalStore(await testDb(), () => now);
    await store.create("old", video());
    now = new Date("2026-12-01T01:00:00Z");
    await store.create("new", video());
    expect((await store.stale("queued", 30 * 60_000)).map((r) => r.id)).toEqual(["old"]);
  });
});

describe("needsApproval", () => {
  it("asks for generated videos by default and leaves the channels already in production automatic", () => {
    expect(needsApproval(undefined, "generated")).toBe(true);
    expect(needsApproval("default", "automatic")).toBe(false);
    expect(needsApproval("manual", "automatic")).toBe(true);
    expect(needsApproval("auto", "generated")).toBe(false);
  });
});

describe("channel heartbeat", () => {
  const at = (iso: string) => new Date(iso);

  it("reports an idle channel once, and again only after it produced and stopped", async () => {
    const db = await testDb();
    await addChannel(db, "a");
    await addChannel(db, "off", "inactive");
    await recordChannelActivity("a", undefined, db, at("2026-12-01T00:00:00Z"));
    await recordChannelActivity("off", undefined, db, at("2026-12-01T00:00:00Z"));
    expect(await findIdleChannels(db, at("2026-12-02T01:00:00Z"))).toEqual([]);
    expect(await findIdleChannels(db, at("2026-12-02T03:00:00Z"))).toEqual([{ id: "a", name: "Canal a", hours: 27 }]);
    await markIdleReported(db, "a", at("2026-12-02T03:00:00Z"));
    expect(await findIdleChannels(db, at("2026-12-03T03:00:00Z"))).toEqual([]);
    await recordChannelActivity("a", 74, db, at("2026-12-03T04:00:00Z"));
    expect(await findIdleChannels(db, at("2026-12-05T04:00:00Z"))).toEqual([]);
    expect(await findIdleChannels(db, at("2026-12-06T07:00:00Z"))).toHaveLength(1);
  });

  it("never breaks a run: no database or a failing one is only logged", async () => {
    await expect(recordChannelActivity("a", 1, null)).resolves.toBeUndefined();
    for (const failure of [new Error("down"), "down"]) {
      await expect(recordChannelActivity("a", 1, { query: async () => { throw failure; } } as never)).resolves.toBeUndefined();
    }
    await expect(recordChannelActivity("a")).resolves.toBeUndefined();
  });
});

describe("DbContentHistory", () => {
  it("remembers per channel, newest first, and refreshes a repeated subject", async () => {
    const db = await testDb();
    let now = "2026-12-01T00:00:00Z";
    const history = new DbContentHistory(db, "a", () => new Date(now));
    await history.add("dev:repo", "x/y", "Um");
    now = "2026-12-02T00:00:00Z";
    await history.add("dev:tool", "z/w", "Dois");
    expect((await history.recent()).map((h) => h.title)).toEqual(["Dois", "Um"]);
    now = "2026-12-03T00:00:00Z";
    await history.add("dev:repo", "x/y", "Um de novo");
    expect((await history.recent()).map((h) => h.title)).toEqual(["Um de novo", "Dois"]);
    expect(await new DbContentHistory(db, "b").recent()).toEqual([]);
  });
});
