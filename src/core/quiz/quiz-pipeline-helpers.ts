import type { Quiz, QuizQuestion } from "./quiz.domain.js";
import { OUTRO_COMMENT, OUTRO_SUBSCRIBE } from "./quiz-outro.js";
import { escapeHtml } from "../telegram-formatting.js";

export { buildQuizEngagementComment } from "../youtube-comment.service.js";

export const buildRevealNarration = (question: QuizQuestion): string =>
  `Letra ${question.resposta_correta}: ${question.opcoes[question.resposta_correta]}!`;

export const buildOutroNarration = (quiz: Quiz): string =>
  `${quiz.fato_curioso}. ${OUTRO_COMMENT} ${OUTRO_SUBSCRIBE}`;

export const buildTelegramCaption = (quiz: Quiz, watermarkText: string): string =>
  `🏆 <b>${escapeHtml(quiz.titulo_youtube)}</b>\n\nPrimeira pergunta: ${escapeHtml(quiz.perguntas[0]?.pergunta ?? "")}\n\nCanal: ${watermarkText}\n\n#quiz #shorts`;

export const buildYoutubeRelayCaption = (quiz: Quiz, url: string): string =>
  `📺 <b>O quiz "${escapeHtml(quiz.tema.toUpperCase())}" já está no YouTube!</b>\n\nAssista e deixe aquele like: ${escapeHtml(url)}`;

export const buildOutputFileName = (quiz: Quiz): string => `quiz_${quiz.tema.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 80)}_${Date.now()}.mp4`;

export const buildYoutubeMetadata = (quiz: Quiz, watermarkText: string): { title: string; description: string; tags: string[] } => {
  const slug = quiz.tema.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");
  return {
    title: quiz.titulo_youtube || `${quiz.perguntas[0]?.pergunta ?? quiz.tema} 🧠`,
    description: `${quiz.hook} Teste seus conhecimentos de ${quiz.tema} em ${quiz.perguntas.length} perguntas — a última quase ninguém acerta.\n` +
      `Comenta quantas você acertou e se inscreve para o próximo!\n\n` +
      `#shorts #quiz #${slug}\n\nCanal: ${watermarkText}`,
    tags: [...(quiz.tags || []), quiz.tema, "quiz"],
  };
};
