import { describe, expect, it } from "vitest";
import { parseByteRange } from "../../src/server/byte-range.js";

describe("parseByteRange", () => {
  it("ignores a missing header, other units, multiple ranges and bad syntax", () => {
    for (const header of [undefined, "", "items=0-1", "bytes=0-1,4-5", "bytes=-", "bytes=a-b", "bytes=5-2"]) {
      expect(parseByteRange(header, 100)).toBeNull();
    }
  });

  it("reads closed, open-ended and suffix ranges", () => {
    expect(parseByteRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseByteRange(" bytes=90- ", 100)).toEqual({ start: 90, end: 99 });
    expect(parseByteRange("bytes=-5", 100)).toEqual({ start: 95, end: 99 });
  });

  it("clamps an end or a suffix past the file to its last byte", () => {
    expect(parseByteRange("bytes=95-500", 100)).toEqual({ start: 95, end: 99 });
    expect(parseByteRange("bytes=-500", 100)).toEqual({ start: 0, end: 99 });
  });

  it("flags ranges that start past the end, empty suffixes and empty files as unsatisfiable", () => {
    expect(parseByteRange("bytes=100-", 100)).toBe("unsatisfiable");
    expect(parseByteRange("bytes=999999-", 100)).toBe("unsatisfiable");
    expect(parseByteRange("bytes=-0", 100)).toBe("unsatisfiable");
    expect(parseByteRange("bytes=-5", 0)).toBe("unsatisfiable");
  });
});
