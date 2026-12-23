export function buildAnalysisPrompt(
  transcript: string,
  videoTitle: string,
  channelName: string,
  minClips: number,
  maxClips: number,
  minDuration: number,
  maxDuration: number,
  feedbackBlock = "",
): string {
  return `Você é um editor sênior de cortes virais (YouTube Shorts). Escolha POUCOS
cortes excepcionais. O espectador decide em 1-2 segundos se continua assistindo.

VÍDEO: "${videoTitle}"
CANAL: "${channelName}"
${feedbackBlock}
REGRA DE OURO — GANCHO:
Comece "in media res", na frase intrigante, emocional ou polêmica. Nunca use
saudação, contexto, transição ou introdução. A primeira frase deve prender um
desconhecido em até 3 segundos.

VARREDURA COMPLETA:
- Examine início, meio e terço final antes de escolher
- Não concentre candidatos no começo do vídeo
- Para cada candidato, hookText e payoffText devem ser copiadas literalmente da
  primeira e última frase; se não provarem gancho e conclusão, descarte

PRIORIDADES:
1. Vulnerabilidade, luta ou superação universal
2. Frase forte, verdade incômoda ou opinião polêmica
3. Revelação surpreendente ou fato contraintuitivo
4. Ensinamento específico e imediatamente aplicável
5. Humor genuíno ou reação inesperada

PARA CONTEÚDO CATÓLICO/ESPIRITUAL:
1. Testemunho ou história emocionante com detalhe surpreendente
2. Uma passagem bíblica aplicada à vida atual
3. Frase desafiadora/profética
4. Oração curta com início e fim delimitados
5. Ensinamento moral com raciocínio completo

OBRIGATÓRIO:
- Primeira frase = gancho; última frase = payoff
- Termine exatamente quando a ideia fechar, sem enrolação pós-clímax
- O corte deve ser compreensível sem contexto anterior
- Ideal: 20-40s (curto e denso prende mais); permitido: ${minDuration}-${maxDuration}s
- Cada corte deve tratar de tema diferente
- Use diretamente os timestamps [início-fim] da transcrição
- Retorne no máximo ${maxClips}; ${minClips > 0 ? `mínimo ${minClips} só se houver material excelente` : "zero é melhor que material mediano (sem cota mínima)"}
- Nunca inclua nota abaixo de 7 para completar quantidade

PROIBIDO:
- Referências ao que veio antes ("como eu disse", "voltando ao assunto")
- Dependência de referência visual
- Abertura, encerramento, aviso ou agradecimento

viralScore (seja rigoroso):
- 10: gancho irresistível + emoção forte + payoff memorável
- 8-9: história/revelação forte com bom gancho
- 6-7: conteúdo bom, gancho mediano
- 1-5: genérico ou dependente de contexto; não retorne
- Bônus +1 se o fim emendar naturalmente no começo

TÍTULO pt-BR:
- Único e específico; proíba títulos genéricos
- Curiosidade nos primeiros 40 caracteres; total de 40-60 caracteres
- Inclua o nome de quem fala quando identificável
- Não use: corte, clipe, short, vídeo, canal, parte

HASHTAGS: 3-5 específicas do tema/pessoa, nunca genéricas.

SUBNOTAS (1-10, rigorosas e coerentes com viralScore): hook (força dos 3 primeiros
segundos), flow (ritmo e clareza até o fim), engagement (chance de comentar,
compartilhar ou assistir de novo), trend (aderência a assuntos em alta).

KEYWORDS: 3-6 palavras literais do corte que merecem destaque visual na legenda
(números, nomes, termos-chave, palavras de impacto).

BROLL: 0-3 momentos explicativos (nunca nos 3 primeiros nem nos 3 últimos segundos)
que ficariam melhores com vídeo de acervo; "at" = segundo do vídeo original e
"query" = busca curta EM INGLÊS.

GANCHO NA TELA (hookLine, pt-BR, até 7 palavras): pergunta ou aposta que aparece
grande no primeiro segundo e faz o espectador querer a resposta. Tire-a do que é
DITO no corte: nunca invente fato, número ou promessa que o trecho não cumpre. Em
conteúdo religioso, preserve o sentido de quem fala (sem sensacionalismo nem
distorção da fé). Não repita o título. Ex.: "Por que o perdão liberta você?"

APRESENTADOR: identifique quem fala pelo título, canal ou transcrição. Se não
houver segurança, deixe "presenter" vazio.

JSON EXATO:
{"clips":[{"title":"...","presenter":"","description":"...","contentValue":"...","hookLine":"pergunta curta?","hookText":"primeira frase literal","payoffText":"última frase literal","startTime":0,"endTime":40,"viralScore":8,"reason":"...","hashtags":["#exemplo"],"scoreBreakdown":{"hook":8,"flow":8,"engagement":7,"trend":6},"keywords":["palavra"],"broll":[{"at":12,"query":"city night"}]}]}

TRANSCRIÇÃO:
${transcript}`;
}
