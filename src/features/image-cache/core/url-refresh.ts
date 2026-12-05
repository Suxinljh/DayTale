import { api } from "@/services/api-client";

import type { ImageIdentity, ImageVariant } from "./types";

/**
 * Signed URLs live ~5 minutes. A page that stays open longer would otherwise
 * fail every not-yet-cached photo with a 403, so the cache refreshes through
 * the existing batch endpoint instead of retrying the dead URL.
 */
const EXPIRY_MARGIN_SECONDS = 30;
/** Collects ids for a few milliseconds so one screen refresh is one request. */
const BATCH_WINDOW_MS = 50;

const MAX_IDS_PER_REQUEST = 200;

export function isExpiringSoon(
  src: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const expiry = expiryOf(src);
  if (expiry === null) return true;
  return expiry - nowSeconds <= EXPIRY_MARGIN_SECONDS;
}

/** Strictly past its expiry — the URL can only fail, never succeed. */
export function isExpired(
  src: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const expiry = expiryOf(src);
  return expiry !== null && expiry <= nowSeconds;
}

function expiryOf(src: string): number | null {
  try {
    const value = Number(
      new URL(src, "https://image-cache.local").searchParams.get("exp"),
    );
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

interface Waiter {
  identity: ImageIdentity;
  settle: (url: string | null) => void;
}

const queue: Waiter[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flush(): void {
  flushTimer = null;
  const batch = queue.splice(0, queue.length);

  const byVariant = new Map<ImageVariant, Waiter[]>();
  for (const waiter of batch) {
    const list = byVariant.get(waiter.identity.variant) ?? [];
    list.push(waiter);
    byVariant.set(waiter.identity.variant, list);
  }

  for (const [variant, waiters] of byVariant) {
    for (let index = 0; index < waiters.length; index += MAX_IDS_PER_REQUEST) {
      const slice = waiters.slice(index, index + MAX_IDS_PER_REQUEST);
      const assetIds = [...new Set(slice.map((waiter) => waiter.identity.assetId))];

      api.assets
        .accessUrls({ assetIds, variant })
        .then((urls) => {
          for (const waiter of slice) {
            waiter.settle(urls[waiter.identity.assetId] ?? null);
          }
        })
        .catch(() => {
          for (const waiter of slice) waiter.settle(null);
        });
    }
  }
}

/**
 * Re-signs one photo. Resolves `null` when the server will not hand out a URL —
 * the caller then keeps the old URL and lets the component render its
 * placeholder rather than inventing an authorization.
 */
export function refreshImageUrl(identity: ImageIdentity): Promise<string | null> {
  return new Promise((resolve) => {
    queue.push({ identity, settle: resolve });
    if (flushTimer === null) flushTimer = setTimeout(flush, BATCH_WINDOW_MS);
  });
}
