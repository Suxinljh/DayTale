import type { Env } from "@worker/types";

export interface StoredObject {
  key: string;
  size: number;
  contentType: string | undefined;
}

/** HEAD an object so callers can verify what the browser actually uploaded. */
export async function headObject(env: Env, key: string): Promise<StoredObject | null> {
  const object = await env.ALBUM_ASSETS.head(key);
  if (!object) return null;

  return {
    key,
    size: Number(object.size),
    contentType: object.httpMetadata?.contentType,
  };
}

/**
 * Reads the first bytes of an object without downloading it. Used to check the
 * magic number against the MIME type the client declared.
 */
export async function readObjectPrefix(
  env: Env,
  key: string,
  length = 16,
): Promise<Uint8Array | null> {
  const object = await env.ALBUM_ASSETS.get(key, {
    range: { offset: 0, length },
  });
  if (!object) return null;

  return new Uint8Array(await object.arrayBuffer());
}

/** Idempotent delete: a missing object is a successful cleanup. */
export async function deleteObject(env: Env, key: string): Promise<void> {
  await env.ALBUM_ASSETS.delete(key);
}

/**
 * One R2 subrequest for up to 1000 keys. The cron drains in batches because a
 * per-object delete costs a subrequest and caps cleanup at a few thousand a day.
 */
export async function deleteObjects(env: Env, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await env.ALBUM_ASSETS.delete(keys);
}
