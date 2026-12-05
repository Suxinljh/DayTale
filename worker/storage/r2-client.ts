import { ApiError } from "@worker/lib/errors";
import { createPresignedUrl } from "@worker/storage/presign";
import type { Env } from "@worker/types";

export interface StoredObject {
  key: string;
  size: number;
  contentType: string | undefined;
  /** Last modification time (ms); used by the console's orphan guard. */
  uploadedAt: number | null;
}

/**
 * The R2 binding is the fast path, but it can be down while the bucket itself is
 * fine — `wrangler dev` proxies remote bindings and that tunnel fails with a
 * bare "Unspecified error" (a 500 without the CF-R2-Error header). The browser
 * reaches R2 directly through the S3 endpoint for its presigned PUT, so when the
 * binding throws we ask the same endpoint over HTTP instead of failing the
 * upload. Production keeps using the binding; this path only wakes up on error.
 */
function noteFallback(op: string, key: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(JSON.stringify({ event: "storage.binding_fallback", op, key, message }));
}

/** A broken remote binding can hang instead of erroring, so the error path needs a deadline. */
const BINDING_TIMEOUT_MS = 2500;

/**
 * Once the binding is seen failing, stop paying the timeout on every call: one
 * upload verifies four objects (original + thumbnail, metadata + prefix), which
 * would otherwise mean four waits. The breaker re-opens the binding after a
 * minute, so a recovered tunnel is picked up again without a restart.
 */
const BREAKER_MS = 60_000;
let bindingDownUntil = 0;

function bindingIsDown(): boolean {
  return Date.now() < bindingDownUntil;
}

function markBindingDown(): void {
  bindingDownUntil = Date.now() + BREAKER_MS;
}

function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function storageUnavailable(): ApiError {
  return new ApiError(503, "STORAGE_UNAVAILABLE", "对象存储暂时不可用，请稍后重试。");
}

async function headViaSignedUrl(env: Env, key: string): Promise<StoredObject | null> {
  const { url } = await createPresignedUrl(env, "HEAD", key, 60);
  const response = await fetch(url, { method: "HEAD" });
  if (response.status === 404) return null;
  if (!response.ok) throw storageUnavailable();

  return {
    key,
    size: Number(response.headers.get("content-length") ?? 0),
    contentType: response.headers.get("content-type") ?? undefined,
    uploadedAt: Date.parse(response.headers.get("last-modified") ?? "") || null,
  };
}

async function rangeViaSignedUrl(
  env: Env,
  key: string,
  length: number,
): Promise<Uint8Array | null> {
  const { url } = await createPresignedUrl(env, "GET", key, 60);
  const response = await fetch(url, {
    headers: { Range: `bytes=0-${Math.max(length - 1, 0)}` },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`range read failed: ${response.status}`);

  return new Uint8Array(await response.arrayBuffer());
}

/** HEAD an object so callers can verify what the browser actually uploaded. */
export async function headObject(env: Env, key: string): Promise<StoredObject | null> {
  if (bindingIsDown()) {
    return headViaSignedUrl(env, key).catch(() => {
      throw storageUnavailable();
    });
  }

  try {
    const object = await withTimeout(
      env.ALBUM_ASSETS.head(key),
      BINDING_TIMEOUT_MS,
      "r2 head",
    );
    if (!object) return null;

    return {
      key,
      size: Number(object.size),
      contentType: object.httpMetadata?.contentType,
      uploadedAt: object.uploaded ? object.uploaded.getTime() : null,
    };
  } catch (error) {
    markBindingDown();
    noteFallback("head", key, error);
    try {
      return await headViaSignedUrl(env, key);
    } catch {
      throw storageUnavailable();
    }
  }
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
  if (bindingIsDown()) {
    return rangeViaSignedUrl(env, key, length).catch(() => {
      throw storageUnavailable();
    });
  }

  try {
    const object = await withTimeout(
      env.ALBUM_ASSETS.get(key, { range: { offset: 0, length } }),
      BINDING_TIMEOUT_MS,
      "r2 range",
    );
    if (!object) return null;

    return new Uint8Array(await object.arrayBuffer());
  } catch (error) {
    markBindingDown();
    noteFallback("range", key, error);
    try {
      return await rangeViaSignedUrl(env, key, length);
    } catch {
      throw storageUnavailable();
    }
  }
}

export interface StoredStream {
  body: ReadableStream<Uint8Array>;
  etag: string;
  size: number;
}

async function streamViaSignedUrl(env: Env, key: string): Promise<StoredStream | null> {
  const { url } = await createPresignedUrl(env, "GET", key, 60);
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok || !response.body) {
    throw new Error(`stream read failed: ${response.status}`);
  }

  return {
    body: response.body,
    etag: response.headers.get("etag") ?? "",
    size: Number(response.headers.get("content-length") ?? 0),
  };
}

/** Whole object as a stream, for the image gateway. */
export async function getObjectStream(
  env: Env,
  key: string,
): Promise<StoredStream | null> {
  if (bindingIsDown()) {
    return streamViaSignedUrl(env, key).catch(() => {
      throw storageUnavailable();
    });
  }

  try {
    const object = await withTimeout(
      env.ALBUM_ASSETS.get(key),
      BINDING_TIMEOUT_MS,
      "r2 get",
    );
    if (!object) return null;

    return { body: object.body, etag: object.httpEtag, size: object.size };
  } catch (error) {
    markBindingDown();
    noteFallback("get", key, error);
    try {
      return await streamViaSignedUrl(env, key);
    } catch {
      throw storageUnavailable();
    }
  }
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
