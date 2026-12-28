import { expect, it } from "vitest";
import { DbContentHistory } from "../../../src/core/generated/content-history.js";
import { testDb } from "../approval/helpers.js";

it("keeps each channel's subjects apart, newest first, and tolerates a repeated write", async () => {
  const db = await testDb();
  let day = 1;
  const antonio = new DbContentHistory(db, "antonio", () => new Date(Date.UTC(2026, 0, day++)));
  await antonio.add("dev:repo", "a/b", "Primeiro");
  await antonio.add("dev:tool", "c/d", "Segundo");
  await antonio.add("dev:tool", "c/d", "Segundo de novo");
  await new DbContentHistory(db, "outro").add("dev:repo", "x/y", "Outro canal");
  expect((await antonio.recent()).map((item) => item.key)).toEqual(["c/d", "a/b"]);
  expect(await antonio.recent(1)).toHaveLength(1);
});
