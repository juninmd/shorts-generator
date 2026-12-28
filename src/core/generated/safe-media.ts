import fs from "node:fs";
import path from "node:path";
import { probeVideoStream } from "../ffmpeg-bin.js";
import { assertPublicUrl } from "../network-policy.js";

const MAX_REDIRECTS = 3;
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
/** Smaller pictures are badges and icons. */
const MIN_SIDE_PX = 200;
/** Wider than this is a link banner ("join our Discord"), not a picture of the subject. */
const MAX_ASPECT = 3;
/** A small file can declare a huge picture and use up the memory of the job when it is decoded. */
const MAX_PIXELS = 40_000_000;
const TIMEOUT_MS = 30_000;
const EXTENSIONS: Record<string, string> = {
  "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif",
};

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Fetches a third-party URL. Every hop is checked, so a redirect cannot reach the cluster network. */
async function fetchPublic(url: string, fetchImpl: Fetch): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(current);
    const response = await fetchImpl(current, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return response;
    current = new URL(location, current).href;
  }
  throw new Error("Redirecionamentos demais");
}

/** Reads at most `maxBytes`, whatever the server says the size is. */
async function readCapped(response: Response, maxBytes: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error(`Imagem maior que ${maxBytes} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Downloads one image from an untrusted source into `dir`; the extension comes from the content type. */
export async function downloadImage(
  url: string,
  dir: string,
  name: string,
  fetchImpl: Fetch = fetch,
  maxBytes = MAX_IMAGE_BYTES,
): Promise<string> {
  const response = await fetchPublic(url, fetchImpl);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = (response.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  const extension = EXTENSIONS[type];
  if (!extension) throw new Error(`Tipo de imagem não aceito: ${type || "desconhecido"}`);
  const data = await readCapped(response, maxBytes);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}${extension}`);
  fs.writeFileSync(file, data);
  // Animated WebP and damaged files pass as images but stop ffmpeg in the middle of a render.
  const { width = 0, height = 0 } = await probeVideoStream(file);
  if (Math.min(width, height) < MIN_SIDE_PX || width / height > MAX_ASPECT || width * height > MAX_PIXELS) {
    fs.rmSync(file, { force: true });
    throw new Error(`Imagem ilegível, pequena, estreita ou grande demais (${width}x${height})`);
  }
  return file;
}
