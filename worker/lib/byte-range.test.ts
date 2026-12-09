import { describe, expect, it } from "vitest";

import { parseByteRange } from "./byte-range";

const SIZE = 1000;

describe("parseByteRange", () => {
  it("returns null without a header", () => {
    expect(parseByteRange(undefined, SIZE)).toBeNull();
  });

  it("serves everything after an open-ended offset", () => {
    expect(parseByteRange("bytes=400-", SIZE)).toEqual({
      offset: 400,
      length: 600,
      end: 999,
    });
  });

  it("clamps a closed range to the object", () => {
    expect(parseByteRange("bytes=0-499", SIZE)).toEqual({
      offset: 0,
      length: 500,
      end: 499,
    });
    expect(parseByteRange("bytes=900-5000", SIZE)).toEqual({
      offset: 900,
      length: 100,
      end: 999,
    });
  });

  it("ignores ranges it cannot honour", () => {
    expect(parseByteRange("bytes=-500", SIZE)).toBeNull();
    expect(parseByteRange("bytes=1000-", SIZE)).toBeNull();
    expect(parseByteRange("bytes=500-400", SIZE)).toBeNull();
    expect(parseByteRange("items=0-1", SIZE)).toBeNull();
    expect(parseByteRange("bytes=abc-", SIZE)).toBeNull();
  });
});
