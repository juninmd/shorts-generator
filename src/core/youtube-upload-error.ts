/** The request left, but nobody can tell whether YouTube kept the video. Sending again may duplicate it. */
export class UploadUnconfirmedError extends Error {
  constructor() {
    super("o YouTube não confirmou o envio; confira no Studio se o vídeo entrou no ar");
    this.name = "UploadUnconfirmedError";
  }
}

const NEVER_CONNECTED = new Set(["ENOENT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"]);

/** True only when YouTube answered with a refusal, or was never reached. */
export function wasRefused(error: unknown): boolean {
  const { code, status, response } = (error ?? {}) as { code?: unknown; status?: unknown; response?: { status?: unknown } };
  if (NEVER_CONNECTED.has(String(code))) return true;
  const http = Number(response?.status ?? status ?? code);
  return http >= 400 && http < 500;
}
