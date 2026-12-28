import { OUTRO_LINE_CHARS, wrapText } from "./quiz-assets.service.js";
import { OUTRO_TAIL_SECONDS, type Quiz, type QuizTimeline } from "./quiz.domain.js";

export const OUTRO_COMMENT = "Comenta quantas você acertou";
export const OUTRO_SUBSCRIBE = "e se inscreve para o próximo quiz!";

export interface OutroSteps {
  /** Start of each wrapped line of the curious fact. */
  readonly lines: number[];
  readonly comment: number;
  readonly subscribe: number;
}

/** Seconds each part of the outro is spoken, estimated from its share of the text. */
export function outroSteps(quiz: Quiz, timeline: QuizTimeline): OutroSteps {
  const parts = [...wrapText(quiz.fato_curioso, OUTRO_LINE_CHARS).split("\n"), OUTRO_COMMENT, OUTRO_SUBSCRIBE];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const seconds = timeline.total - OUTRO_TAIL_SECONDS - timeline.outroStart;
  let spoken = 0;
  const starts = parts.map((part) => {
    const start = timeline.outroStart + (seconds * spoken) / total;
    spoken += part.length;
    return start;
  });
  return { lines: starts.slice(0, -2), comment: starts.at(-2)!, subscribe: starts.at(-1)! };
}
