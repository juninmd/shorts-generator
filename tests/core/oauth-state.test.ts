import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { signState, verifyState } from "../../src/core/oauth-state.js";

describe("oauth-state", () => {
  it("round-trips a payload signed with the same secret", () => {
    const state = signState({ channelId: "santidade-catolica" }, "client-secret");
    expect(verifyState<{ channelId: string }>(state, "client-secret")).toMatchObject({
      channelId: "santidade-catolica",
    });
  });

  it("rejects a tampered payload and a different secret", () => {
    const state = signState({ channelId: "santidade-catolica" }, "client-secret");
    const [, signature] = state.split(".");
    const forged = Buffer.from(JSON.stringify({ channelId: "quiz-channel", exp: Date.now() + 60_000 }))
      .toString("base64url");
    expect(verifyState(`${forged}.${signature}`, "client-secret")).toBeNull();
    expect(verifyState(state, "other-secret")).toBeNull();
    expect(verifyState("channel1", "client-secret")).toBeNull();
  });

  it("rejects an expired state", () => {
    const now = 1_700_000_000_000;
    const state = signState({ channelId: "c1" }, "s", now);
    expect(verifyState(state, "s", now + 7 * 24 * 3600_000 + 1)).toBeNull();
  });

  it("rejects a correctly signed payload that is not JSON", () => {
    const payload = Buffer.from("not-json").toString("base64url");
    const sig = createHmac("sha256", "s").update(payload).digest("base64url");
    expect(verifyState(`${payload}.${sig}`, "s")).toBeNull();
  });

  it("rejects a malformed signature without throwing", () => {
    const state = signState({ channelId: "c1" }, "s");
    expect(verifyState(`${state}x`, "s")).toBeNull();
    expect(verifyState("payload.", "s")).toBeNull();
  });
});
