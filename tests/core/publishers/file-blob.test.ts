import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { fileBlob } from "../../../src/core/publishers/http.js";

describe("fileBlob", () => {
  let dir = "";
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

  it("is a lazy Blob of the file that fetch sends whole, with a Content-Length equal to its size", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "file-blob-"));
    const file = path.join(dir, "clip.mp4");
    const bytes = Buffer.alloc(256 * 1024, 7);
    fs.writeFileSync(file, bytes);

    const blob = await fileBlob(file);
    expect(blob.size).toBe(bytes.length);
    expect(blob.type).toBe("video/mp4");

    const received = await new Promise<{ length: string | undefined; chunked: boolean; body: Buffer }>((resolve) => {
      const server = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
          res.end("{}");
          server.close();
          resolve({ length: req.headers["content-length"], chunked: req.headers["transfer-encoding"] === "chunked", body: Buffer.concat(chunks) });
        });
      }).listen(0, "127.0.0.1", () => {
        const { port } = server.address() as AddressInfo;
        void fetch(`http://127.0.0.1:${port}/upload`, { method: "POST", body: blob });
      });
    });
    expect(received.length).toBe(String(bytes.length));
    expect(received.chunked).toBe(false);
    expect(received.body.equals(bytes)).toBe(true);
  });

  it("keeps a custom content type", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "file-blob-"));
    const file = path.join(dir, "a.bin");
    fs.writeFileSync(file, "abc");
    expect((await fileBlob(file, "application/octet-stream")).type).toBe("application/octet-stream");
  });
});
