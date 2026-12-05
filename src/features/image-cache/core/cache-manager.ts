import { buildCacheKey, parseImageUrl } from "./cache-keys";
import * as defaultIndex from "./cache-index";
import * as defaultStorage from "./cache-storage";
import { namespaceFor } from "./cache-storage";
import {
  DEFAULT_EVICTION_OPTIONS,
  planEviction,
  resolveTotalBudget,
  type EvictionOptions,
} from "./cache-eviction";
import type { CacheEntry, ImageIdentity, ImageIntent } from "./types";
import { isExpired, isExpiringSoon, refreshImageUrl } from "./url-refresh";

/**
 * Thumbnails are the repeated view: they are small, always on screen, and the
 * whole point of the cache. An original is cached only when the user actually
 * opened it in the viewer (`intent: "view"`), never because a grid fell back
 * to it.
 */
const ORIGINAL_CACHE_LIMIT_BYTES = 25 * 1024 * 1024;

/** `lastAccessAt` drives LRU; rewriting it on every render would thrash IDB. */
const ACCESS_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export interface ResolvedImage {
  /** Blob URL when served from cache, otherwise the original signed URL. */
  src: string;
  release: () => void;
}

export interface ResolveOptions {
  accountId: string | null;
  src: string;
  intent?: ImageIntent;
}

export interface CacheManagerDeps {
  storage: {
    read(accountId: string, key: string): Promise<Blob | null>;
    write(
      accountId: string,
      key: string,
      blob: Blob,
      contentType: string,
    ): Promise<boolean>;
    removeKeys(accountId: string, keys: string[]): Promise<void>;
    removeNamespace(accountId: string): Promise<void>;
    removeNamespaceByName?(name: string): Promise<void>;
    listNamespaces?(): Promise<string[]>;
  };
  index: {
    get(key: string): Promise<CacheEntry | null>;
    put(entry: CacheEntry): Promise<void>;
    deleteEntries(keys: string[]): Promise<void>;
    entriesForAccount(accountId: string): Promise<CacheEntry[]>;
    allEntries?(): Promise<CacheEntry[]>;
  };
  request: (url: string) => Promise<Response>;
  /** Re-signs an expired URL; `null` means the server refused. */
  refresh?: (identity: ImageIdentity) => Promise<string | null>;
  /** Storage availability hint used to size the cache budget. */
  estimate?: () => Promise<{ quota: number } | null>;
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
  now: () => number;
  /** False when the browser withholds Cache Storage or IndexedDB. */
  isAvailable: () => boolean;
  eviction?: EvictionOptions;
  /** Called after a successful write so eviction can run off the hot path. */
  onWrite?: (accountId: string, entry: CacheEntry) => void;
}

/** Cacheability is a property of the variant plus why it is displayed. */
export function isCacheable(identity: ImageIdentity, intent: ImageIntent): boolean {
  if (identity.variant === "thumbnail") return true;
  return intent === "view";
}

function defaultDeps(): CacheManagerDeps {
  return {
    storage: {
      read: defaultStorage.readBlob,
      write: defaultStorage.writeBlob,
      removeKeys: defaultStorage.removeKeys,
      removeNamespace: defaultStorage.removeNamespace,
      removeNamespaceByName: defaultStorage.removeNamespaceByName,
      listNamespaces: defaultStorage.listNamespaces,
    },
    index: {
      get: defaultIndex.getEntry,
      put: defaultIndex.putEntry,
      deleteEntries: defaultIndex.deleteEntries,
      entriesForAccount: defaultIndex.entriesForAccount,
      allEntries: defaultIndex.allEntries,
    },
    request: (url) => fetch(url, { credentials: "omit" }),
    refresh: refreshImageUrl,
    estimate: async () => {
      if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
      const { quota } = await navigator.storage.estimate();
      return quota === undefined ? null : { quota };
    },
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => URL.revokeObjectURL(url),
    now: () => Date.now(),
    isAvailable: () =>
      defaultStorage.isCacheStorageAvailable() && defaultIndex.isIndexedDbAvailable(),
  };
}

export interface CacheManager {
  resolve(options: ResolveOptions): Promise<ResolvedImage>;
  /** Synchronous memory hit, so a remount never waits on IDB. */
  peek(accountId: string | null, src: string, intent?: ImageIntent): string | null;
  removeKeys(accountId: string, keys: string[]): Promise<void>;
  purgeAsset(accountId: string, assetId: string): Promise<void>;
  purgeAlbum(accountId: string, albumId: string): Promise<void>;
  purgeMoment(accountId: string, momentId: string): Promise<void>;
  purgeAccount(accountId: string): Promise<void>;
  /** Drops bytes/metadata of any other account found on this device. */
  purgeForeignAccounts(accountId: string): Promise<void>;
  entries(accountId: string): Promise<CacheEntry[]>;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
}

export function createCacheManager(deps: CacheManagerDeps = defaultDeps()): CacheManager {
  /** Live Blob URLs, ref-counted so one unmount cannot revoke another's image. */
  const live = new Map<string, { url: string; refs: number }>();
  /** In-flight downloads, so a grid plus a viewer fetch a photo once. */
  const inFlight = new Map<string, Promise<Blob | null>>();
  let enabled = true;

  function acquire(key: string): string | null {
    const entry = live.get(key);
    if (!entry) return null;
    entry.refs += 1;
    return entry.url;
  }

  function release(key: string): void {
    const entry = live.get(key);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs > 0) return;
    live.delete(key);
    deps.revokeObjectURL(entry.url);
  }

  async function touch(entry: CacheEntry): Promise<void> {
    const now = deps.now();
    if (now - entry.lastAccessAt < ACCESS_TOUCH_INTERVAL_MS) return;
    await deps.index.put({ ...entry, lastAccessAt: now });
  }

  async function store(
    accountId: string,
    identity: ImageIdentity,
    key: string,
    blob: Blob,
    intent: ImageIntent,
  ): Promise<void> {
    if (!isCacheable(identity, intent)) return;
    if (identity.variant === "original" && blob.size > ORIGINAL_CACHE_LIMIT_BYTES) return;

    const contentType = blob.type || "image/webp";
    await deps.storage.write(accountId, key, blob, contentType);

    const now = deps.now();
    const entry: CacheEntry = {
      key,
      accountId,
      albumId: identity.albumId,
      momentId: identity.momentId,
      assetId: identity.assetId,
      variant: identity.variant,
      version: 1,
      size: blob.size,
      createdAt: now,
      lastAccessAt: now,
    };
    try {
      await deps.index.put(entry);
    } catch (error) {
      // Bytes without an index row would never be evicted: undo the write.
      await deps.storage.removeKeys(accountId, [key]).catch(() => undefined);
      throw error;
    }
    deps.onWrite?.(accountId, entry);
    void runEviction(accountId);
  }

  const evicting = new Set<string>();

  /** Runs after a write, never inside the render path, never throwing. */
  async function runEviction(accountId: string): Promise<void> {
    if (evicting.has(accountId)) return;
    evicting.add(accountId);

    try {
      const rows = await deps.index.entriesForAccount(accountId);
      const estimate = deps.estimate ? await deps.estimate().catch(() => null) : null;
      const base = deps.eviction ?? DEFAULT_EVICTION_OPTIONS;
      const keys = planEviction(rows, {
        ...base,
        totalBudget: resolveTotalBudget(estimate),
      });
      if (keys.length > 0) await removeKeys(accountId, keys);
    } catch {
      // Shedding space is housekeeping; failing it must not affect the photo.
    } finally {
      evicting.delete(accountId);
    }
  }

  /**
   * Fetches the bytes, re-signing first when the URL is at the end of its life.
   * A 403 means the signature ran out between the check and the request, so it
   * gets exactly one retry with a fresh URL.
   */
  async function fetchBytes(
    src: string,
    identity: ImageIdentity,
  ): Promise<Response | null> {
    let target = src;

    if (deps.refresh && isExpiringSoon(target)) {
      const refreshed = await deps.refresh(identity).catch(() => null);
      if (refreshed) target = refreshed;
    }

    let response: Response;
    try {
      response = await deps.request(target);
    } catch (error) {
      /**
       * A 403 from a cross-origin image host surfaces as a CORS TypeError, not
       * a status. Only an URL that is provably past its expiry justifies a
       * retry — otherwise this would fire the refresh endpoint while offline.
       */
      if (!deps.refresh || !isExpired(target)) throw error;

      const refreshed = await deps.refresh(identity).catch(() => null);
      if (!refreshed) throw error;
      response = await deps.request(refreshed);
      return response;
    }

    if (response.status === 403 && deps.refresh) {
      const refreshed = await deps.refresh(identity).catch(() => null);
      if (refreshed) {
        response = await deps.request(refreshed);
      }
    }

    return response;
  }
  async function download(
    accountId: string,
    identity: ImageIdentity,
    key: string,
    src: string,
    intent: ImageIntent,
  ): Promise<Blob | null> {
    const cached = await deps.storage.read(accountId, key);
    if (cached) {
      const entry = await deps.index.get(key);
      if (entry) void touch(entry);
      return cached;
    }

    const pending = inFlight.get(key);
    if (pending) return pending;

    const task = (async () => {
      const response = await fetchBytes(src, identity);
      if (!response?.ok) return null;

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.startsWith("image/")) return null;

      const blob = await response.blob();
      if (blob.size === 0) return null;

      // A cache write is an optimisation: if the browser refuses to store the
      // bytes (quota, private mode) the photo still has to appear.
      try {
        await store(accountId, identity, key, blob, intent);
      } catch {
        return blob;
      }
      return blob;
    })()
      .catch(() => null)
      .finally(() => inFlight.delete(key));

    inFlight.set(key, task);
    return task;
  }

  async function resolve({
    accountId,
    src,
    intent = "browse",
  }: ResolveOptions): Promise<ResolvedImage> {
    const passthrough: ResolvedImage = { src, release: () => undefined };

    const identity = parseImageUrl(src);
    if (!enabled || !accountId || !identity) return passthrough;
    if (!isCacheable(identity, intent)) return passthrough;

    const key = buildCacheKey(accountId, identity);
    const memory = acquire(key);
    if (memory) return { src: memory, release: () => release(key) };

    if (!deps.isAvailable()) return passthrough;

    try {
      const blob = await download(accountId, identity, key, src, intent);
      if (!blob) return passthrough;

      // Another consumer may have resolved the same key while this awaited.
      const existing = acquire(key);
      if (existing) return { src: existing, release: () => release(key) };

      const url = deps.createObjectURL(blob);
      live.set(key, { url, refs: 1 });
      return { src: url, release: () => release(key) };
    } catch {
      // Any storage fault degrades to the plain <img> path, never to an error.
      return passthrough;
    }
  }

  function peek(
    accountId: string | null,
    src: string,
    intent: ImageIntent = "browse",
  ): string | null {
    if (!enabled || !accountId) return null;
    const identity = parseImageUrl(src);
    if (!identity || !isCacheable(identity, intent)) return null;
    return live.get(buildCacheKey(accountId, identity))?.url ?? null;
  }

  async function removeKeys(accountId: string, keys: string[]): Promise<void> {
    if (keys.length === 0) return;

    // Drop memory copies first: a revoked URL must never be handed out again.
    for (const key of keys) {
      const entry = live.get(key);
      if (!entry) continue;
      live.delete(key);
      deps.revokeObjectURL(entry.url);
    }

    await Promise.all([
      deps.storage.removeKeys(accountId, keys),
      deps.index.deleteEntries(keys),
    ]);
  }

  async function purgeAccount(accountId: string): Promise<void> {
    for (const [key, entry] of live) {
      if (!key.includes(`/${accountId}/`)) continue;
      live.delete(key);
      deps.revokeObjectURL(entry.url);
    }

    await Promise.all([
      deps.storage.removeNamespace(accountId),
      deps.index
        .entriesForAccount(accountId)
        .then((rows) => deps.index.deleteEntries(rows.map((row) => row.key))),
    ]);
  }

  async function purgeBy(
    accountId: string,
    filter: (entry: CacheEntry) => boolean,
  ): Promise<void> {
    const rows = await deps.index.entriesForAccount(accountId);
    await removeKeys(
      accountId,
      rows.filter(filter).map((row) => row.key),
    );
  }

  /**
   * A sign-out normally clears its own account, so anything else still on disk
   * belongs to an account that once failed to clean up. Bytes are the private
   * part: those namespaces go unconditionally; metadata follows.
   */
  async function purgeForeignAccounts(accountId: string): Promise<void> {
    const own = namespaceFor(accountId);

    if (deps.storage.listNamespaces && deps.storage.removeNamespaceByName) {
      const namespaces = await deps.storage.listNamespaces();
      await Promise.all(
        namespaces
          .filter((name) => name !== own)
          .map((name) =>
            deps.storage.removeNamespaceByName?.(name).catch(() => undefined),
          ),
      );
    }

    if (deps.index.allEntries) {
      const rows = await deps.index.allEntries();
      const foreignKeys = rows
        .filter((entry) => entry.accountId !== accountId)
        .map((entry) => entry.key);
      await deps.index.deleteEntries(foreignKeys);
    }
  }

  return {
    resolve,
    peek,
    removeKeys,
    purgeAsset: (accountId, assetId) =>
      purgeBy(accountId, (entry) => entry.assetId === assetId),
    purgeAlbum: (accountId, albumId) =>
      purgeBy(accountId, (entry) => entry.albumId === albumId),
    purgeMoment: (accountId, momentId) =>
      purgeBy(accountId, (entry) => entry.momentId === momentId),
    purgeAccount,
    purgeForeignAccounts,
    entries: (accountId) => deps.index.entriesForAccount(accountId),
    setEnabled: (value) => {
      enabled = value;
    },
    isEnabled: () => enabled,
  };
}

export const imageCache = createCacheManager();
