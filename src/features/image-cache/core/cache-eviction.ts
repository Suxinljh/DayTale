import type { CacheEntry, ImageVariant } from "./types";

const MB = 1024 * 1024;

/** Soft budget; the real ceiling is `min(this, share of the browser quota)`. */
export const TOTAL_BUDGET_BYTES = 500 * MB;

export const VARIANT_BUDGET_BYTES: Record<ImageVariant, number> = {
  thumbnail: 200 * MB,
  original: 300 * MB,
};

/** How much of the origin quota the cache may claim before it starts shedding. */
const QUOTA_SHARE = 0.5;

export interface EvictionOptions {
  totalBudget: number;
  variantBudgets: Record<ImageVariant, number>;
}

export const DEFAULT_EVICTION_OPTIONS: EvictionOptions = {
  totalBudget: TOTAL_BUDGET_BYTES,
  variantBudgets: VARIANT_BUDGET_BYTES,
};

/** Originals are the expensive, least-repeated copies: they go first. */
const VARIANT_PRIORITY: Record<ImageVariant, number> = {
  original: 0,
  thumbnail: 1,
};

function totalSize(entries: CacheEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.size, 0);
}

/**
 * Returns the keys to delete, in eviction order. Pure on purpose: the caller
 * owns the storage writes, and the policy can be reasoned about in a test.
 */
export function planEviction(
  entries: CacheEntry[],
  options: EvictionOptions = DEFAULT_EVICTION_OPTIONS,
): string[] {
  const byAge = [...entries].sort((a, b) => a.lastAccessAt - b.lastAccessAt);
  const doomed = new Set<string>();
  const alive = () => byAge.filter((entry) => !doomed.has(entry.key));
  const aliveOf = (variant: ImageVariant) =>
    alive().filter((entry) => entry.variant === variant);

  // Pass 1: each variant against its own budget.
  for (const variant of Object.keys(options.variantBudgets) as ImageVariant[]) {
    const budget = options.variantBudgets[variant];
    let size = totalSize(aliveOf(variant));

    for (const entry of aliveOf(variant)) {
      if (size <= budget) break;
      doomed.add(entry.key);
      size -= entry.size;
    }
  }

  // Pass 2: the whole cache against the total budget, oldest originals first.
  let total = totalSize(alive());
  const order = [...alive()].sort(
    (a, b) =>
      VARIANT_PRIORITY[a.variant] - VARIANT_PRIORITY[b.variant] ||
      a.lastAccessAt - b.lastAccessAt,
  );

  for (const entry of order) {
    if (total <= options.totalBudget) break;
    doomed.add(entry.key);
    total -= entry.size;
  }

  return [...doomed];
}

/**
 * The effective total budget: the soft cap, but never more than half of what
 * the browser says this origin may keep — otherwise a 300 MB quota would be
 * filled with photos the browser is about to evict anyway.
 */
export function resolveTotalBudget(estimate: { quota: number } | null): number {
  if (!estimate || !Number.isFinite(estimate.quota) || estimate.quota <= 0) {
    return TOTAL_BUDGET_BYTES;
  }
  return Math.min(TOTAL_BUDGET_BYTES, Math.floor(estimate.quota * QUOTA_SHARE));
}
