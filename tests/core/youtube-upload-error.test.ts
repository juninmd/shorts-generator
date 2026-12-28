import { expect, it } from "vitest";
import { wasRefused } from "../../src/core/youtube-upload-error.js";

it.each([
  ["quota or bad token", { response: { status: 403 } }, true],
  ["numeric code from the client", { code: 400 }, true],
  ["never connected", { code: "ENOTFOUND" }, true],
  ["dropped mid-upload", { code: "ECONNRESET" }, false],
  ["server error after the bytes", { response: { status: 503 } }, false],
  ["unknown failure", undefined, false],
])("%s", (_, error, refused) => expect(wasRefused(error)).toBe(refused));
