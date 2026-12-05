import { describe, expect, it } from "vitest";

import { alignExpiry } from "@worker/storage/image-url";

const TTL = 300;
const BUCKET = 300;
const BASE = 1_800_000_000; // a bucket boundary

describe("alignExpiry", () => {
  it("keeps the same expiry for every second inside one bucket", () => {
    const first = alignExpiry(BASE, TTL, BUCKET);
    const last = alignExpiry(BASE + BUCKET - 1, TTL, BUCKET);

    expect(first).toBe(BASE + BUCKET + TTL);
    expect(last).toBe(first);
  });

  it("moves to a new expiry once the next bucket starts", () => {
    expect(alignExpiry(BASE + BUCKET, TTL, BUCKET)).toBe(BASE + 2 * BUCKET + TTL);
  });

  it("never shortens the configured lifetime", () => {
    for (let offset = 0; offset < 900; offset += 7) {
      const now = BASE + offset;
      expect(alignExpiry(now, TTL, BUCKET) - now).toBeGreaterThanOrEqual(TTL);
    }
  });

  it("caps the lifetime at one bucket beyond the TTL", () => {
    for (let offset = 0; offset < 900; offset += 7) {
      const now = BASE + offset;
      expect(alignExpiry(now, TTL, BUCKET) - now).toBeLessThanOrEqual(TTL + BUCKET);
    }
  });

  it("keeps a TTL longer than the bucket valid", () => {
    const now = BASE + 1;
    expect(alignExpiry(now, 900, BUCKET) - now).toBeGreaterThanOrEqual(900);
  });
});
