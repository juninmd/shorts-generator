import fs from "node:fs";
import path from "node:path";

/** Everything one TikTok account needs, in one private folder: session, history and failures. */
export interface StudioFiles {
  dir: string;
  cookies: string;
  uploaded: string;
  failed: string;
}

export function studioFiles(dir = process.env.TIKTOK_STUDIO_DIR || "tiktok-studio"): StudioFiles {
  return {
    dir,
    cookies: path.join(dir, "cookies.json"),
    uploaded: path.join(dir, "uploaded_videos.json"),
    failed: path.join(dir, "failed_videos.json"),
  };
}

/** `failed`: never reached publish, retried. `unconfirmed`: may be live, someone has to check. */
export interface Failure {
  status: "failed" | "unconfirmed";
  reason: string;
  at: string;
}

export type Failures = Record<string, Failure>;

/** A corrupt file never reads as "nothing sent yet": that would publish everything again. */
async function readState<T>(file: string, empty: T, parse: (data: unknown) => T): Promise<T> {
  let raw: string;
  try {
    raw = await fs.promises.readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty;
    throw error;
  }
  try {
    return parse(JSON.parse(raw));
  } catch (error) {
    throw new Error(`Não foi possível ler ${file} (${(error as Error).message}). Corrija ou apague o arquivo antes de continuar.`);
  }
}

/** Temp file plus rename, so a crash mid-write cannot truncate the history. */
async function writeState(file: string, data: unknown): Promise<void> {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(`${file}.tmp`, JSON.stringify(data, null, 2));
  await fs.promises.rename(`${file}.tmp`, file);
}

export function loadUploaded(files: StudioFiles): Promise<Set<string>> {
  return readState(files.uploaded, new Set<string>(), (data) => {
    if (!Array.isArray(data) || !data.every((item) => typeof item === "string")) {
      throw new TypeError("esperado um array de nomes de arquivo");
    }
    return new Set<string>(data);
  });
}

export function saveUploaded(files: StudioFiles, uploaded: Set<string>): Promise<void> {
  return writeState(files.uploaded, [...uploaded]);
}

export function loadFailures(files: StudioFiles): Promise<Failures> {
  return readState<Failures>(files.failed, {}, (data) => {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new TypeError("esperado um objeto");
    return data as Failures;
  });
}

export function saveFailures(files: StudioFiles, failures: Failures): Promise<void> {
  return writeState(files.failed, failures);
}

/** Session cookies as exported by the browser, or null when the file is missing or is not a JSON array. */
export async function loadCookies<T>(files: StudioFiles): Promise<T[] | null> {
  try {
    const data: unknown = JSON.parse(await fs.promises.readFile(files.cookies, "utf8"));
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}
