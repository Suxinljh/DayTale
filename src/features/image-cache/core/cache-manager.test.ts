import { describe, expect, it, vi } from "vitest";

import { createCacheManager, type CacheManagerDeps } from "./cache-manager";
import type { CacheEntry } from "./types";

const THUMB =
  "https://img.luckysuxin.top/img/albums/a1/moments/m1/thumbnails/asset-1.webp?exp=1&sig=x";
const ORIGINAL =
  "https://img.luckysuxin.top/img/albums/a1/moments/m1/originals/asset-2.jpeg?exp=1&sig=y";

const ACCOUNT = "user-1";

/** In-memory stand-in for Cache Storage + IndexedDB, with failure switches. */
function fakeDeps(overrides: Partial<CacheManagerDeps> = {}) {
  const blobs = new Map<string, Blob>();
  const rows = new Map<string, CacheEntry>();
  const revoked: string[] = [];
  let objectUrls = 0;
  let failWrites = false;

  const deps: CacheManagerDeps = {
    storage: {
      read: async (_accountId, key) => blobs.get(key) ?? null,
      write: async (_accountId, key, blob) => {
        if (failWrites) throw new Error("quota exceeded");
        blobs.set(key, blob);
        return true;
      },
      removeKeys: async (_accountId, keys) => {
        for (const key of keys) blobs.delete(key);
      },
      removeNamespace: async () => blobs.clear(),
    },
    index: {
      get: async (key) => rows.get(key) ?? null,
      put: async (entry) => {
        rows.set(entry.key, entry);
      },
      deleteEntries: async (keys) => {
        for (const key of keys) rows.delete(key);
      },
      entriesForAccount: async () => [...rows.values()],
    },
    request: vi.fn(async () => {
      const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/webp" });
      return new Response(blob, { headers: { "content-type": "image/webp" } });
    }),
    createObjectURL: () => `blob:fake/${(objectUrls += 1)}`,
    revokeObjectURL: (url) => revoked.push(url),
    now: () => 1_700_000_000_000,
    isAvailable: () => true,
    ...overrides,
  };

  return {
    deps,
    blobs,
    rows,
    revoked,
    fail: () => {
      failWrites = true;
    },
  };
}

describe("cache manager", () => {
  it("downloads once, then serves the next mount from the byte cache", async () => {
    const fake = fakeDeps();
    const cache = createCacheManager(fake.deps);

    const first = await cache.resolve({ accountId: ACCOUNT, src: THUMB });
    expect(first.src).toMatch(/^blob:/);
    expect(fake.blobs.size).toBe(1);
    first.release();

    const second = await cache.resolve({ accountId: ACCOUNT, src: THUMB });
    expect(second.src).toMatch(/^blob:/);
    expect(fake.deps.request).toHaveBeenCalledTimes(1);
    second.release();
  });

  it("collapses concurrent requests for the same photo", async () => {
    const fake = fakeDeps();
    const cache = createCacheManager(fake.deps);

    const [a, b] = await Promise.all([
      cache.resolve({ accountId: ACCOUNT, src: THUMB }),
      cache.resolve({ accountId: ACCOUNT, src: THUMB }),
    ]);

    expect(fake.deps.request).toHaveBeenCalledTimes(1);
    expect(a.src).toBe(b.src);
  });

  it("never caches an original that is only being browsed", async () => {
    const fake = fakeDeps();
    const cache = createCacheManager(fake.deps);

    const resolved = await cache.resolve({ accountId: ACCOUNT, src: ORIGINAL });

    expect(resolved.src).toBe(ORIGINAL);
    expect(fake.blobs.size).toBe(0);
  });

  it("caches an original the user opened in the viewer", async () => {
    const fake = fakeDeps();
    const cache = createCacheManager(fake.deps);

    const resolved = await cache.resolve({
      accountId: ACCOUNT,
      src: ORIGINAL,
      intent: "view",
    });

    expect(resolved.src).toMatch(/^blob:/);
    expect(fake.rows.size).toBe(1);
  });

  it("still shows the photo when storage refuses the write", async () => {
    const fake = fakeDeps();
    fake.fail();
    const cache = createCacheManager(fake.deps);

    const resolved = await cache.resolve({ accountId: ACCOUNT, src: THUMB });

    // Displayed from the downloaded bytes, just not persisted anywhere.
    expect(resolved.src).toMatch(/^blob:/);
    expect(fake.blobs.size).toBe(0);
    expect(fake.rows.size).toBe(0);
  });

  it("bypasses everything when signed out or unavailable", async () => {
    const fake = fakeDeps({ isAvailable: () => false });
    const cache = createCacheManager(fake.deps);

    expect((await cache.resolve({ accountId: null, src: THUMB })).src).toBe(THUMB);
    expect((await cache.resolve({ accountId: ACCOUNT, src: THUMB })).src).toBe(THUMB);
  });

  it("revokes a Blob URL only after the last consumer releases it", async () => {
    const fake = fakeDeps();
    const cache = createCacheManager(fake.deps);

    const first = await cache.resolve({ accountId: ACCOUNT, src: THUMB });
    const second = await cache.resolve({ accountId: ACCOUNT, src: THUMB });

    first.release();
    expect(fake.revoked).toHaveLength(0);

    second.release();
    expect(fake.revoked).toEqual([first.src]);
  });

  it("drops cached entries for a deleted asset", async () => {
    const fake = fakeDeps();
    const cache = createCacheManager(fake.deps);

    await cache.resolve({ accountId: ACCOUNT, src: THUMB });
    await cache.purgeAsset(ACCOUNT, "asset-1");

    expect(fake.blobs.size).toBe(0);
    expect(fake.rows.size).toBe(0);
  });
});
