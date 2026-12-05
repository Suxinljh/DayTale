import type { CacheEntry } from "./types";

/**
 * IndexedDB metadata for the byte cache.
 *
 * Cache Storage can only answer "is this key here", which is not enough for
 * account isolation, per-album cleanup or LRU eviction — those need an index
 * we can query. The two stores are written as a pair and healed by treating a
 * missing blob as a miss.
 */
const DB_NAME = "daytale-image-cache";
const DB_VERSION = 1;
const STORE = "entries";

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains(STORE)) return;

      const store = db.createObjectStore(STORE, { keyPath: "key" });
      store.createIndex("byAccount", "accountId");
      store.createIndex("byAccountAccess", ["accountId", "lastAccessAt"]);
      store.createIndex("byAccountAlbum", ["accountId", "albumId"]);
      store.createIndex("byAccountMoment", ["accountId", "momentId"]);
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onblocked = () => reject(new Error("IndexedDB open blocked"));
  }).catch((error: unknown) => {
    // A failed open must be retried on the next call, not cached forever.
    dbPromise = null;
    throw error;
  });

  return dbPromise;
}

function requestOf<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = run(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("IndexedDB failed"));
      }),
  );
}

export async function getEntry(key: string): Promise<CacheEntry | null> {
  return (await requestOf("readonly", (store) => store.get(key))) ?? null;
}

export async function putEntry(entry: CacheEntry): Promise<void> {
  await requestOf("readwrite", (store) => store.put(entry));
}

export async function deleteEntries(keys: string[]): Promise<void> {
  if (keys.length === 0) return;

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const key of keys) store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB delete aborted"));
  });
}

function entriesFromIndex(
  indexName: string,
  query: IDBValidKey | IDBKeyRange,
): Promise<CacheEntry[]> {
  return requestOf("readonly", (store) =>
    store.index(indexName).getAll(query),
  ) as Promise<CacheEntry[]>;
}

export function entriesForAccount(accountId: string): Promise<CacheEntry[]> {
  return entriesFromIndex("byAccount", accountId);
}

/** Every row, used to sweep metadata left behind by another account. */
export function allEntries(): Promise<CacheEntry[]> {
  return requestOf("readonly", (store) => store.getAll()) as Promise<CacheEntry[]>;
}

export async function entriesForAlbum(
  accountId: string,
  albumId: string,
): Promise<CacheEntry[]> {
  try {
    return await entriesFromIndex("byAccountAlbum", [accountId, albumId]);
  } catch {
    return [];
  }
}

export async function entriesForMoment(
  accountId: string,
  momentId: string,
): Promise<CacheEntry[]> {
  try {
    return await entriesFromIndex("byAccountMoment", [accountId, momentId]);
  } catch {
    return [];
  }
}

export async function entriesForAsset(
  accountId: string,
  assetId: string,
): Promise<CacheEntry[]> {
  const all = await entriesForAccount(accountId);
  return all.filter((entry) => entry.assetId === assetId);
}
