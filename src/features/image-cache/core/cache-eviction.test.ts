import { describe, expect, it } from "vitest";

import { planEviction, resolveTotalBudget } from "./cache-eviction";
import type { CacheEntry, ImageVariant } from "./types";

const MB = 1024 * 1024;

function entry(
  assetId: string,
  variant: ImageVariant,
  sizeMb: number,
  lastAccessAt: number,
): CacheEntry {
  return {
    key: `key-${assetId}-${variant}`,
    accountId: "user-1",
    albumId: "a1",
    momentId: "m1",
    assetId,
    variant,
    version: 1,
    size: sizeMb * MB,
    createdAt: lastAccessAt,
    lastAccessAt,
  };
}

const BUDGETS = {
  totalBudget: 500 * MB,
  variantBudgets: { thumbnail: 200 * MB, original: 300 * MB },
};

describe("planEviction", () => {
  it("keeps everything when both levels are under budget", () => {
    const rows = [entry("a", "thumbnail", 10, 1), entry("b", "original", 20, 2)];
    expect(planEviction(rows, BUDGETS)).toEqual([]);
  });

  it("evicts the least recently used thumbnails past their budget", () => {
    const rows = [entry("old", "thumbnail", 150, 1), entry("new", "thumbnail", 100, 2)];
    expect(planEviction(rows, BUDGETS)).toEqual(["key-old-thumbnail"]);
  });

  it("evicts originals before thumbnails when the total budget is exceeded", () => {
    const rows = [
      entry("t1", "thumbnail", 190, 1),
      entry("o1", "original", 150, 2),
      entry("o2", "original", 150, 3),
    ];
    const keys = planEviction(rows, { ...BUDGETS, totalBudget: 400 * MB });

    // Both variants fit their own budgets; only the total is over.
    expect(keys).toEqual(["key-o1-original"]);
    expect(keys).not.toContain("key-t1-thumbnail");
  });

  it("does not return the same key twice when both passes hit it", () => {
    const rows = [entry("o1", "original", 400, 1), entry("o2", "original", 400, 2)];
    const keys = planEviction(rows, BUDGETS);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("stops as soon as the total budget is met", () => {
    const rows = [entry("o1", "original", 200, 1), entry("o2", "original", 200, 2)];
    const keys = planEviction(rows, {
      totalBudget: 250 * MB,
      variantBudgets: { thumbnail: 1000 * MB, original: 1000 * MB },
    });

    expect(keys).toEqual(["key-o1-original"]);
  });
});

describe("resolveTotalBudget", () => {
  it("falls back to the soft cap without an estimate", () => {
    expect(resolveTotalBudget(null)).toBe(500 * MB);
  });

  it("never claims more than half of the origin quota", () => {
    expect(resolveTotalBudget({ quota: 600 * MB })).toBe(300 * MB);
  });

  it("keeps the soft cap when the quota is generous", () => {
    expect(resolveTotalBudget({ quota: 10_000 * MB })).toBe(500 * MB);
  });
});
