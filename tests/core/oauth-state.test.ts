import { describe, expect, it } from "vitest";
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
});
