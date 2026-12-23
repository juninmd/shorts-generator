import { describe, expect, it } from "vitest";
import { DEFAULT_BRAND } from "../../../src/core/brand-template.js";
import { DISCLOSURE_TEXT, disclosureEvents, headingEvents } from "../../../src/core/achados/achados-overlays.js";
import { script } from "./achados-fixture.js";

describe("achados overlays", () => {
  it("keeps the disclosure badge on screen for the whole video, inside the safe zone", () => {
    const [plate, text] = disclosureEvents(30, 1080, DEFAULT_BRAND);
    expect(plate).toMatch(/^Dialogue: 3,0:00:00\.00,0:00:30\.00,Default/);
    expect(plate).toContain("\\p1}m 0 0 l");
    expect(text).toContain(DISCLOSURE_TEXT);
    expect(text).toContain("\\pos(540,228)");
    const y = Number(plate!.match(/\\pos\(\d+,(\d+)\)/)![1]);
    expect(y).toBeGreaterThan(192);
  });

  it("draws one heading per scene, a bigger highlighted hook and a boxed CTA", () => {
    const scenes = script().scenes;
    const segments = scenes.map((s, i) => ({ start: i * 5, end: i * 5 + 5, text: s.narration }));
    const events = headingEvents(scenes, segments, 1080, DEFAULT_BRAND);
    expect(events).toHaveLength(scenes.length + 1);
    expect(events[0]).toContain("\\fs116");
    expect(events[0]).toContain("\\1c&H00FFFF&");
    expect(events[0]).toContain("CAFÉ FRIO?");
    expect(events[1]).toContain("\\fs96");
    expect(events[1]).toContain("\\1c&HFFFFFF&");
    const [plate, cta] = events.slice(-2);
    expect(plate).toMatch(/^Dialogue: 2,0:00:25\.00,0:00:30\.00/);
    expect(plate).toContain("\\fad(120,0)");
    expect(cta).toContain("LINK NA DESCRIÇÃO");
    expect(cta).toContain("\\1c&H000000&");
  });

  it("skips scenes without a timeline segment", () => {
    expect(headingEvents(script().scenes, [], 1080, DEFAULT_BRAND)).toEqual([]);
  });
});
