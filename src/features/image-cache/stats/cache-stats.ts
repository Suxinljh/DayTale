import { imageCache } from "../core/cache-manager";
import type { ImageVariant } from "../core/types";

export interface CacheStats {
  totalBytes: number;
  count: number;
  byVariant: Record<ImageVariant, number>;
  /** Browser-reported numbers; `null` when the API is unavailable. */
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

/**
 * Reads what this device actually holds. Metadata is the source of truth for
 * the breakdown; the browser estimate only adds quota context, because Cache
 * Storage reports a single blob for the whole origin.
 */
export async function readCacheStats(accountId: string | null): Promise<CacheStats> {
  const stats: CacheStats = {
    totalBytes: 0,
    count: 0,
    byVariant: { thumbnail: 0, original: 0 },
    usage: null,
    quota: null,
    persisted: null,
  };

  if (!accountId) return stats;

  try {
    const entries = await imageCache.entries(accountId);
    for (const entry of entries) {
      stats.count += 1;
      stats.totalBytes += entry.size;
      stats.byVariant[entry.variant] += entry.size;
    }
  } catch {
    // Storage unavailable: report zeros rather than failing the settings page.
  }

  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      stats.usage = estimate.usage ?? null;
      stats.quota = estimate.quota ?? null;
    } catch {
      // Optional context only.
    }
  }

  if (typeof navigator !== "undefined" && navigator.storage?.persisted) {
    try {
      stats.persisted = await navigator.storage.persisted();
    } catch {
      stats.persisted = null;
    }
  }

  return stats;
}

/** Asks the browser to stop evicting this origin under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Removes every cached photo of this account. Server data is never touched. */
export async function clearImageCache(accountId: string | null): Promise<void> {
  if (!accountId) return;
  await imageCache.purgeAccount(accountId);
}
