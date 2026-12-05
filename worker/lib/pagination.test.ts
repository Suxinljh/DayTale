import { describe, expect, it } from "vitest";

import { ApiError } from "@worker/lib/errors";
import {
  albumsCursorSchema,
  decodeCursor,
  encodeCursor,
  MAX_PAGE_SIZE,
  parseLimit,
} from "@worker/lib/pagination";

describe("parseLimit", () => {
  it("falls back when the value is missing or not a number", () => {
    expect(parseLimit(undefined)).toBe(50);
    expect(parseLimit(null)).toBe(50);
    expect(parseLimit("abc")).toBe(50);
    expect(parseLimit("0")).toBe(50);
    expect(parseLimit("-5")).toBe(50);
  });

  it("clamps to the maximum page size", () => {
    expect(parseLimit("25")).toBe(25);
    expect(parseLimit("999")).toBe(MAX_PAGE_SIZE);
    expect(parseLimit("12.9")).toBe(12);
  });
});

describe("cursor round trip", () => {
  it("survives encode/decode without changing the sort key", () => {
    const payload = { u: 1764825600000, i: "3f19d0a2-8d5e-4c5b-9f1a-0f5d7c3b2a10" };
    const decoded = decodeCursor(encodeCursor(payload), albumsCursorSchema);
    expect(decoded).toEqual(payload);
  });

  it("produces a URL-safe string", () => {
    const cursor = encodeCursor({ u: 1, i: "a/b+c=d" });
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("returns undefined when the cursor is absent", () => {
    expect(decodeCursor(undefined, albumsCursorSchema)).toBeUndefined();
    expect(decodeCursor("", albumsCursorSchema)).toBeUndefined();
  });

  it("rejects a cursor that does not match the schema", () => {
    const invalid = encodeCursor({ u: "not-a-number", i: "abc" });
    expect(() => decodeCursor(invalid, albumsCursorSchema)).toThrow(ApiError);
  });

  it("rejects garbage instead of silently restarting the page", () => {
    expect(() => decodeCursor("not-base64-json", albumsCursorSchema)).toThrow(ApiError);
  });
});
