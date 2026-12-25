import fs from "node:fs";
import { Readable } from "node:stream";
import { parseByteRange } from "./byte-range.js";

const toWeb = (stream: fs.ReadStream): ReadableStream => Readable.toWeb(stream) as ReadableStream;

/**
 * Streams an mp4 from disk instead of buffering it whole, so memory stays flat
 * under concurrent downloads. A single `Range` gets 206 with only those bytes,
 * which players need to seek (and Safari needs to play at all) and download
 * tools use to resume.
 */
export function videoFileResponse(file: string, headers: Record<string, string>, rangeHeader?: string): Response {
  const { size } = fs.statSync(file);
  const base = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", ...headers };
  const range = parseByteRange(rangeHeader, size);

  if (range === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
  }
  if (range) {
    return new Response(toWeb(fs.createReadStream(file, { start: range.start, end: range.end })), {
      status: 206,
      headers: {
        ...base,
        "Content-Length": String(range.end - range.start + 1),
        "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
      },
    });
  }
  return new Response(toWeb(fs.createReadStream(file)), {
    headers: { ...base, "Content-Length": String(size) },
  });
}
