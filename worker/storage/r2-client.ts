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

/** Idempotent delete: a missing object is a successful cleanup. */
export async function deleteObject(env: Env, key: string): Promise<void> {
  await env.ALBUM_ASSETS.delete(key);
}
