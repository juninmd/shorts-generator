import { describe, expect, it } from "vitest";
import { failedChecks, isApproved, type Review } from "../../src/core/clip-quality-schema.js";

const ALL_PASS = {
  selfContained: 0.95,
  completeEnding: 0.95,
  logicalFlow: 0.95,
  titleSupported: 0.95,
  notSponsored: 0.99,
};

const review = (overrides: Partial<Review> = {}): Review => ({
  candidateIndex: 0,
  editorialScore: 9,
  hookScore: 9,
  standaloneScore: 9,
  payoffScore: 9,
  approved: true,
  reason: "ok",
  checks: ALL_PASS,
  ...overrides,
});

describe("clip-quality-schema yes/no checks", () => {
  it("approves a clip only when every check clears its bar", () => {
    expect(isApproved(review(), 7)).toBe(true);
  });

  it("rejects a clip whose checks object is absent (a missing check is not a pass)", () => {
    const { checks: _omitted, ...noChecks } = review();
    expect(isApproved(noChecks as Review, 7)).toBe(false);
    expect(failedChecks(noChecks as Review)).toEqual(
      ["selfContained", "completeEnding", "logicalFlow", "titleSupported", "notSponsored"],
    );
  });

  it("rejects a clip with one check missing from the checks object", () => {
    const partial = review({ checks: { ...ALL_PASS, completeEnding: undefined } });
    expect(isApproved(partial, 7)).toBe(false);
    expect(failedChecks(partial)).toEqual(["completeEnding"]);
  });

  it("rejects a clip with one check below its bar", () => {
    const failing = review({ checks: { ...ALL_PASS, notSponsored: 0.5 } });
    expect(isApproved(failing, 7)).toBe(false);
    expect(failedChecks(failing)).toEqual(["notSponsored"]);
  });

  it("still rejects a clip whose model verdict is not approved", () => {
    expect(isApproved(review({ approved: false }), 7)).toBe(false);
  });
});
