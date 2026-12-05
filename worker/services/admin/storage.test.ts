import { describe, expect, it } from "vitest";

import { isOrphanTooFresh } from "./storage.service";

/** The 24h guard exists to avoid deleting an upload whose `complete` is late. */
describe("isOrphanTooFresh", () => {
  const now = 10_000_000_000;

  it("blocks objects younger than 24h", () => {
    expect(isOrphanTooFresh(now - 60_000, now)).toBe(true);
    expect(isOrphanTooFresh(now - 24 * 60 * 60 * 1000 + 1, now)).toBe(true);
  });

  it("allows objects older than 24h", () => {
    expect(isOrphanTooFresh(now - 24 * 60 * 60 * 1000, now)).toBe(false);
    expect(isOrphanTooFresh(now - 7 * 24 * 60 * 60 * 1000, now)).toBe(false);
  });

  it("keeps unknown timestamps eligible (the caller already confirmed the object exists)", () => {
    expect(isOrphanTooFresh(null, now)).toBe(false);
  });
});
