import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { videoFileResponse } from "../../src/server/video-response.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-response-"));
const file = path.join(dir, "clip.mp4");
fs.writeFileSync(file, "0123456789abcdefghij");

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("videoFileResponse (real file)", () => {
  it("streams the whole file with Accept-Ranges when no Range is sent", async () => {
    const res = videoFileResponse(file, { "X-Extra": "1" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("20");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("x-extra")).toBe("1");
    expect(await res.text()).toBe("0123456789abcdefghij");
  });

  it("answers bytes=0-9 with 206 and exactly those 10 bytes", async () => {
    const res = videoFileResponse(file, {}, "bytes=0-9");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-length")).toBe("10");
    expect(res.headers.get("content-range")).toBe("bytes 0-9/20");
    expect(await res.text()).toBe("0123456789");
  });

  it("serves the tail for a suffix range", async () => {
    const res = videoFileResponse(file, {}, "bytes=-3");
    expect(res.headers.get("content-range")).toBe("bytes 17-19/20");
    expect(await res.text()).toBe("hij");
  });

  it("answers 416 with the full size when the range starts past the end", async () => {
    const res = videoFileResponse(file, {}, "bytes=20-");
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */20");
    expect(await res.text()).toBe("");
  });

  it("falls back to the whole file for a Range it does not serve", async () => {
    const res = videoFileResponse(file, {}, "bytes=0-1,5-6");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("0123456789abcdefghij");
  });
});
