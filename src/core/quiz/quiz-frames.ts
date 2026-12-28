import { esc, wrapText, type QuestionTextFiles } from "./quiz-assets.service.js";
import { outroSteps } from "./quiz-outro.js";
import { TIMER_SECONDS, type Quiz, type QuizTimeline } from "./quiz.domain.js";

/**
 * Video layer of the quiz: one legible, safe-area aware frame with a dark panel
 * behind the text, a shadow on every glyph, and a countdown chip that never
 * collides with a long question. Kept apart from the audio/input assembly in
 * `quiz-filters.service.ts`.
 */

export interface FrameAssets {
  fontFile: string;
  textFiles: QuestionTextFiles[];
  outroTxtPath: string;
  outroLinePaths: string[];
  hookTxtPath: string;
  hasLogo: boolean;
  /** Input index of the logo, -1 when absent. */
  logoIdx: number;
  watermarkText: string;
  /** Background art already provides the dark text area, so no panel is painted. */
  hasPanel?: boolean;
  /** A still picture needs movement added; the gradient already moves. */
  isStill?: boolean;
}

const LETTERS = ["A", "B", "C", "D"] as const;
const OPTION_Y: Record<(typeof LETTERS)[number], number> = { A: 820, B: 1040, C: 1260, D: 1480 };
/** Text panel: keeps captions readable over any gradient without hiding the background. */
const PANEL = "drawbox=x=36:y=360:w=1008:h=1200:color=black@0.30:t=fill";
/** Still art slides a little, or nothing moves between two texts; 18 px keeps its frame clear of the text. */
const DRIFT = "scale=1116:1984:force_original_aspect_ratio=increase,crop=1080:1920:'(iw-1080)/2+18*sin(t/2)':'(ih-1920)/2+18*cos(t/2.6)'";
const SHADOW = "shadowcolor=black@0.7:shadowx=3:shadowy=3";

/** Smaller type for a question that wraps to more lines, so it never reaches the options. */
export function questionFontSize(question: string): number {
  const lines = wrapText(question, 24).split("\n").length;
  if (lines <= 2) return 56;
  if (lines === 3) return 48;
  return 42;
}

/** The whole picture chain, from the background input to `[vout]`. */
export function buildFrameFilters(quiz: Quiz, timeline: QuizTimeline, a: FrameAssets): string[] {
  const filters: string[] = [
    `[0:v]${a.isStill === true ? DRIFT : "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"},`
      + "eq=contrast=1.05:saturation=1.06[vbg]",
  ];
  // Hand-made art already has its own dark area and border: painting the generic
  // panel over it would cover the frame that makes the art worth using.
  if (a.hasPanel === true) {
    filters.push("[vbg]copy[vpanel]");
  } else {
    filters.push(`[vbg]${PANEL}[vpanel]`);
  }
  let vC = "vpanel";
  let vI = 0;
  const draw = (spec: string) => {
    filters.push(`[${vC}]${spec}[v${vI}]`);
    vC = `v${vI++}`;
  };
  const t = (s: number) => s.toFixed(2);
  // expansion=none: drawtext reads "%" as a command and drops the whole line ("78% do ar", "50%").
  const dt = (source: string, color: string, size: number, x: string, y: number, extra = "") =>
    `drawtext=${source}:expansion=none:fontfile='${a.fontFile}':fontcolor=${color}:fontsize=${size}:x=${x}:y=${y}`
    + `:bordercolor=black:borderw=3:${SHADOW}${extra}`;

  // On hand-made art the panel starts around y=220: branding goes above it instead
  // of sitting on the border. On the gradient it keeps the current top margin.
  const logoY = a.hasPanel === true ? 96 : 150;
  if (a.hasLogo && a.logoIdx !== -1) {
    filters.push(`[${a.logoIdx}:v]scale=120:-1[logo_scaled]`);
    filters.push(`[${vC}][logo_scaled]overlay=40:${logoY}[vlogo]`);
    vC = "vlogo";
    draw(dt(`text='${a.watermarkText}'`, "white", 32, "180", logoY + 26, ":borderw=2"));
  } else {
    draw(dt(`text='${a.watermarkText}'`, "white", 32, "40", a.hasPanel === true ? 96 : 150, ":borderw=2"));
  }

  // Hook headline during the whole first question block — the swipe decision window.
  const firstReveal = timeline.questions[0]!.revealStart;
  draw(dt(`textfile='${esc(a.hookTxtPath)}'`, "yellow", 54, "(w-text_w)/2", 240,
    `:line_spacing=8:enable='between(t,0,${t(firstReveal)})'`));

  quiz.perguntas.forEach((question, i) => {
    const s = timeline.questions[i]!;
    const files = a.textFiles[i]!;
    const blockEnd = i + 1 < quiz.perguntas.length ? timeline.questions[i + 1]!.qStart : timeline.outroStart;
    const window = `:enable='between(t,${t(s.qStart)},${t(blockEnd)})'`;
    const correct = question.resposta_correta;
    const questionSize = questionFontSize(question.pergunta);

    draw(dt(`text='PERGUNTA ${i + 1}/${quiz.perguntas.length}'`, "yellow", 34, "(w-text_w)/2", 390, window));
    // One drawtext per wrapped line: a textfile block is left-aligned, a line is not.
    const lineHeight = Math.round(questionSize * 1.22);
    files.qLinePaths.forEach((linePath, j) => {
      draw(dt(`textfile='${esc(linePath)}'`, "white", questionSize, "(w-text_w)/2", 460 + j * lineHeight, window));
    });

    for (const opt of LETTERS) {
      const optFile = files.optTxtPaths[opt];
      if (!optFile) continue;
      if (opt === correct) {
        draw(dt(`textfile='${esc(optFile)}'`, "white", 46, "(w-text_w)/2", OPTION_Y[opt],
          `:enable='between(t,${t(s.qStart)},${t(s.revealStart)})'`));
        draw(dt(`textfile='${esc(optFile)}'`, "white", 46, "(w-text_w)/2", OPTION_Y[opt],
          `:box=1:boxcolor=0x2e7d32@0.95:boxborderw=14:enable='between(t,${t(s.revealStart)},${t(blockEnd)})'`));
      } else {
        draw(dt(`textfile='${esc(optFile)}'`, "white@0.92", 46, "(w-text_w)/2", OPTION_Y[opt], window));
      }
    }

    // Countdown on the right (inside the art's text area when the art has one) so a
    // long question never runs under it.
    const timerX = a.hasPanel === true ? "w-text_w-170" : "w-text_w-90";
    for (let k = 0; k < TIMER_SECONDS; k++) {
      draw(dt(`text='${TIMER_SECONDS - k}'`, "yellow", 96, timerX, 700,
        `:box=1:boxcolor=black@0.55:boxborderw=18:enable='between(t,${t(s.timerStart + k)},${t(s.timerStart + k + 1)})'`));
    }
  });

  // Each part enters as it is spoken: a still outro is where people swipe away.
  const steps = outroSteps(quiz, timeline);
  const from = (second: number) => `:enable='gte(t,${t(second)})'`;
  a.outroLinePaths.forEach((linePath, j) => {
    draw(dt(`textfile='${esc(linePath)}'`, "white", 50, "(w-text_w)/2", 520 + j * 62, from(steps.lines[j]!)));
  });
  // A long fact pushes the call to action down instead of running into it.
  const callY = Math.max(1000, 560 + a.outroLinePaths.length * 62);
  draw(dt(`text='COMENTA quantas você acertou!'`, "yellow", 44, "(w-text_w)/2", callY, from(steps.comment)));
  draw(dt(`text='E se inscreve para o próximo!'`, "white", 40, "(w-text_w)/2", callY + 110, from(steps.subscribe)));

  filters.push(`[${vC}]copy[vout]`);
  return filters;
}
