import { describe, expect, it } from "vitest";
import { hookText } from "../../src/core/hook-line.js";
import { generateASSSubtitles } from "../../src/core/subtitle.js";
import { DEFAULT_BRAND } from "../../src/core/brand-template.js";
import type { ShortClip } from "../../src/types.js";

const said = "Você sabe por que o perdão liberta quem perdoa? Eu passei dez anos guardando mágoa.";
const clip = (hookLine?: string): ShortClip => ({
  id: "c", videoId: "v", title: "Padre explica o poder do perdão", description: "", startTime: 0, endTime: 20,
  duration: 20, viralScore: 9, reason: "", hashtags: [], hookLine,
  transcript: [{ start: 0.3, end: 6, text: said }],
  words: said.split(" ").map((word, index) => ({ word, start: 0.3 + index * 0.4, end: 0.6 + index * 0.4 })),
});

describe("hookText", () => {
  it("uses a short hook line that names something said in the clip", () => {
    expect(hookText(clip("  Por que perdoar   liberta você? "))).toBe("Por que perdoar liberta você?");
  });

  it("matches across accents and inflections (perdão / perdoar)", () => {
    expect(hookText(clip("O PERDAO cura?"))).toBe("O PERDAO cura?");
  });

  it("falls back to the title when the line names nothing that is said", () => {
    expect(hookText(clip("Ganhe dinheiro rápido hoje"))).toBe("Padre explica o poder do perdão");
    expect(hookText(clip("E aí?"))).toBe("Padre explica o poder do perdão");
  });

  it("falls back to the title when the line is missing, blank or too long for a card", () => {
    expect(hookText(clip())).toBe("Padre explica o poder do perdão");
    expect(hookText(clip("   "))).toBe("Padre explica o poder do perdão");
    expect(hookText(clip("Por que o perdão liberta quem perdoa mesmo depois de dez anos de mágoa?"))).toBe("Padre explica o poder do perdão");
  });

  it("reads the words when the transcript segments are empty", () => {
    expect(hookText({ ...clip("Dez anos de mágoa?"), transcript: [] })).toBe("Dez anos de mágoa?");
  });
});

describe("hook card in the ASS file", () => {
  it("shows the hook line, wrapped, in the large boxed upper-zone style", () => {
    const ass = generateASSSubtitles(clip("Por que perdoar liberta você?"), 1080, 1920, undefined, "karaoke", DEFAULT_BRAND);
    expect(ass).toContain(",Hook,,0,0,0,,{\\fad(0,300)}Por que perdoar\\Nliberta você?");
    const popIn = generateASSSubtitles(clip("Por que perdoar liberta você?"), 1080, 1920, undefined, "karaoke", { ...DEFAULT_BRAND, loopHook: false });
    expect(popIn).toContain(",Hook,,0,0,0,,{\\fad(150,300)\\fscx92\\fscy92\\t(0,220,\\fscx100\\fscy100)}Por que perdoar\\Nliberta você?");
    expect(ass).toContain("Style: Hook,Poppins ExtraBold,134,&H0000FFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,24,0,8,70,70,250,1");
  });

  it("keeps the title when there is no hook line, and no card when the brand turns it off", () => {
    expect(generateASSSubtitles(clip(), 1080, 1920, undefined, "karaoke", DEFAULT_BRAND)).toContain("}Padre explica o\\Npoder do perdão");
    expect(generateASSSubtitles(clip("Por que perdoar?"), 1080, 1920, undefined, "karaoke", { ...DEFAULT_BRAND, hook: false })).not.toContain(",Hook,,");
  });
});
