const NAMESPACE_PREFIX = "daytale-img-v1-";

/** One Cache Storage namespace per account — the hard boundary between users. */
export function namespaceFor(accountId: string): string {
  return `${NAMESPACE_PREFIX}${accountId}`;
}

export function isCacheStorageAvailable(): boolean {
  return typeof caches !== "undefined" && typeof caches.open === "function";
}

async function openNamespace(accountId: string): Promise<Cache> {
  return caches.open(namespaceFor(accountId));
}

export async function readBlob(accountId: string, key: string): Promise<Blob | null> {
  const cache = await openNamespace(accountId);
  const hit = await cache.match(key);
  if (!hit) return null;

  const blob = await hit.blob();
  // A zero-byte entry is a torn write: drop it so the next read refetches.
  if (blob.size === 0) {
    await cache.delete(key);
    return null;
  }
  return blob;
}

export async function writeBlob(
  accountId: string,
  key: string,
  blob: Blob,
  contentType: string,
): Promise<boolean> {
  const cache = await openNamespace(accountId);
  await cache.put(
    key,
    new Response(blob, {
      headers: { "content-type": contentType || "image/webp" },
    }),
  );
  return true;
}

export async function removeKeys(accountId: string, keys: string[]): Promise<void> {
  if (keys.length === 0) return;

  const cache = await openNamespace(accountId);
  await Promise.all(keys.map((key) => cache.delete(key)));
}

export async function removeNamespace(accountId: string): Promise<void> {
  await caches.delete(namespaceFor(accountId));
}

/** Namespaces left behind by other accounts (a missed sign-out, a crash). */
export async function listNamespaces(): Promise<string[]> {
  const names = await caches.keys();
  return names.filter((name) => name.startsWith(NAMESPACE_PREFIX));
}

export async function removeNamespaceByName(name: string): Promise<void> {
  await caches.delete(name);
}
