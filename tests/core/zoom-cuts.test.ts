import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ffmpegBin } from "../../src/core/ffmpeg-bin.js";
import { planZoomCuts, punchInFilter, sentenceStarts, ZOOM_CUT_SCALE } from "../../src/core/zoom-cuts.js";

const word = (text: string, start: number) => ({ word: text, start, end: start + 0.3 });
/** One sentence every `every` seconds, two words each, from 0.2 s on. */
function talk(sentences: number, every: number) {
  const words = Array.from({ length: sentences }, (_, index) => [word("Frase", 0.2 + index * every), word("curta.", 0.6 + index * every)]).flat();
  return { words, transcript: [], duration: 0.2 + sentences * every };
}

afterEach(() => vi.unstubAllEnvs());

describe("sentenceStarts", () => {
  it("starts a sentence at the first word and after each full stop, question or exclamation", () => {
    const words = [word("Você", 0.3), word("sabe?", 0.7), word("Eu", 1.4), word("sei!", 1.8), word("Então", 2.5), word("vamos…", 2.9), word("Fim.\"", 3.6), word("Sim", 4.2)];
    expect(sentenceStarts({ words, transcript: [], duration: 5 })).toEqual([0.3, 1.4, 2.5, 3.6, 4.2]);
  });

  it("adds segment starts, drops times outside the clip and merges near duplicates", () => {
    const transcript = [{ start: -1, end: 0, text: "x" }, { start: 0.32, end: 2, text: "a" }, { start: 6, end: 9, text: "b" }, { start: 12, end: 13, text: "c" }];
    expect(sentenceStarts({ words: [word("Oi", 0.3)], transcript, duration: 10 })).toEqual([0.3, 6]);
  });

  it("returns nothing for a clip without words or transcript", () => {
    expect(sentenceStarts({ duration: 10 } as never)).toEqual([]);
  });
});

describe("planZoomCuts", () => {
  it("flips at sentence starts (a hair early), at least 2.5 s apart, never in the first 2.5 s", () => {
    // sentences every 1.2 s: 0.2, 1.4, 2.6, 3.8, 5.0, 6.2, 7.4, 8.6
    expect(planZoomCuts(talk(8, 1.2))).toEqual([2.55, 6.15]);
  });

  it("leaves the last second alone", () => {
    const clip = { words: [word("Um.", 0.2), word("Dois.", 3), word("Três.", 6.5)], transcript: [], duration: 7 };
    expect(planZoomCuts(clip)).toEqual([2.95]);
  });

  describe("a sentence longer than 6 s", () => {
    /** One word every 0.4 s from 0.2 s on, no punctuation: a run-on sentence. */
    const runOn = (count: number, commaAfter: number[] = []) => {
      const words = Array.from({ length: count }, (_, index) =>
        word(commaAfter.includes(index) ? "então," : "palavra", Number((0.2 + index * 0.4).toFixed(2))));
      return { words, transcript: [], duration: 0.2 + count * 0.4 };
    };
    const longestStill = (cuts: number[], duration: number) =>
      Math.max(...[0, ...cuts, duration].slice(1).map((at, index) => at - [0, ...cuts][index]!));

    it("never holds the framing longer than 6 s, except for the closing second", () => {
      const clip = runOn(60);
      const cuts = planZoomCuts(clip);
      expect(cuts).toHaveLength(3);
      expect(longestStill(cuts, clip.duration - 1)).toBeLessThanOrEqual(6);
    });

    it("splits right after the last comma in reach", () => {
      // words 7 and 11 follow a comma: 3.0 s and 4.6 s; the next word is at 5.0 s
      expect(planZoomCuts(runOn(20, [6, 10]))[0]).toBe(4.55);
    });

    it("splits at a pause when there is no comma", () => {
      const words = [word("um", 0.2), word("dois", 0.6), word("três", 3.4), word("quatro", 3.75), word("cinco", 4.1)];
      expect(planZoomCuts({ words, transcript: [], duration: 9 })).toEqual([3.35]);
    });

    it("keeps the cut that opens the next sentence", () => {
      const clip = runOn(24, [3, 7, 10, 14]);
      clip.words[17] = word("fim.", 7);
      const cuts = planZoomCuts(clip);
      expect(cuts).toContain(7.35);
      expect(cuts[0]).toBe(4.55);
    });

    it("waits for the next sentence when nobody speaks in between", () => {
      const words = [word("Oi.", 0.2), word("Voltei.", 8)];
      expect(planZoomCuts({ words, transcript: [], duration: 12 })).toEqual([7.95]);
    });

    it("splits long segments of a clip that has no word timings", () => {
      const transcript = [{ start: 0, end: 9, text: "a" }, { start: 9, end: 20, text: "b" }];
      expect(planZoomCuts({ transcript, duration: 20 } as never)).toEqual([8.95]);
    });
  });

  it("is off with ZOOM_CUTS=false", () => {
    vi.stubEnv("ZOOM_CUTS", "false");
    expect(planZoomCuts(talk(8, 3))).toEqual([]);
  });
});

describe("punchInFilter", () => {
  it("adds nothing without cuts", () => {
    expect(punchInFilter(1080, 1920)).toBe("");
    expect(punchInFilter(1080, 1920, [])).toBe("");
  });

  it("toggles a 1.12x zoom at each cut", () => {
    expect(ZOOM_CUT_SCALE).toBe(1.12);
    expect(punchInFilter(1080, 1920, [2.55, 5.15]))
      .toContain("scale=w='ceil(1080*(1+0.12*mod(gte(t,2.55)+gte(t,5.15),2))/2)*2':h=-2:eval=frame");
  });

  it("keeps the breathing punch-in when PUNCH_IN=true, instead of the cuts", () => {
    vi.stubEnv("PUNCH_IN", "true");
    const filter = punchInFilter(1080, 1920, [2.55]);
    expect(filter).toContain("scale=w='ceil(1080*(1+0.07*pow(sin(PI*t/8),2))/2)*2':h=-2:eval=frame");
    expect(filter).not.toContain("gte(t,2.55)");
  });

  /** Renders a white square painted on the exact centre of the frame and returns where it lands. */
  function centreOf(filter: string, seconds: number): { x: number; y: number } {
    const [width, height] = [270, 480];
    const raw = execFileSync(ffmpegBin(), [
      "-v", "error", "-f", "lavfi",
      "-i", `color=black:s=${width}x${height}:r=10:d=8,drawbox=x=${width / 2 - 10}:y=${height / 2 - 10}:w=20:h=20:c=white:t=fill`,
      "-vf", `null${filter},select='eq(n,${seconds * 10})'`,
      "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-",
    ]);
    let [sumX, sumY, lit] = [0, 0, 0];
    raw.forEach((value, index) => {
      if (value <= 128) return;
      sumX += index % width;
      sumY += Math.floor(index / width);
      lit += 1;
    });
    return { x: sumX / lit + 0.5, y: sumY / lit + 0.5 };
  }

  it.each([["zoom cuts", "false"], ["breathing punch-in", "true"]])(
    "keeps the middle of the picture in the middle of the frame while zoomed (%s)",
    (_name, breathing) => {
      vi.stubEnv("PUNCH_IN", breathing);
      const { x, y } = centreOf(punchInFilter(270, 480, [2]), 4);
      expect(Math.abs(x - 135)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(y - 240)).toBeLessThanOrEqual(1.5);
    },
    30_000,
  );
});
