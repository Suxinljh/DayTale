import { encodeObjectKey } from "@worker/storage/object-keys";
import type { Env } from "@worker/types";

const encoder = new TextEncoder();

function imageSecret(env: Env): string {
  return env.IMAGE_URL_SECRET || env.BETTER_AUTH_SECRET;
}

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * `importKey` is not free and every signed URL needs it. An isolate signs
 * hundreds of URLs per list request, so the derived key is cached per secret.
 */
const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  const cached = keyCache.get(secret);
  if (cached) return cached;

  const imported = crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  keyCache.set(secret, imported);
  return imported;
}

async function sign(secret: string, payload: string): Promise<string> {
  const key = await hmacKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toBase64Url(signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

/**
 * Signature URLs are derived from the expiry, so `now + ttl` would mint a new
 * URL on every list response and the browser could never reuse its HTTP entry.
 *
 * The expiry is anchored to the end of the current bucket, plus the TTL:
 * every instant inside one bucket signs to the same timestamp, so the URL
 * stays byte-identical for the whole window while the real lifetime is always
 * at least `ttl` (and at most `ttl + bucket`).
 */
export function alignExpiry(
  nowSeconds: number,
  ttlSeconds: number,
  bucketSeconds = 300,
): number {
  const bucketEnd = (Math.floor(nowSeconds / bucketSeconds) + 1) * bucketSeconds;
  return bucketEnd + ttlSeconds;
}

/**
 * Builds a short-lived URL on the image host, e.g.
 * `https://img.luckysuxin.top/img/albums/{albumId}/.../thumbnails/{assetId}.webp?exp=…&sig=…`
 *
 * The signature covers object key + expiry, so the URL works like a bearer
 * token for that one object — same model as an R2 presigned URL, but on our
 * own domain and without exposing S3 credentials.
 */
export async function buildImageUrl(
  env: Env,
  objectKey: string,
  expiresInSeconds: number,
): Promise<string> {
  const expiresAt = alignExpiry(Math.floor(Date.now() / 1000), expiresInSeconds);
  const signature = await sign(imageSecret(env), `${objectKey}:${expiresAt}`);
  const base = env.IMAGE_BASE_URL.replace(/\/$/, "");

  return `${base}/${encodeObjectKey(objectKey)}?exp=${expiresAt}&sig=${signature}`;
}

export async function verifyImageSignature(
  env: Env,
  objectKey: string,
  expiresAt: string | undefined,
  signature: string | undefined,
): Promise<boolean> {
  if (!expiresAt || !signature) return false;

  const expiry = Number(expiresAt);
  if (!Number.isFinite(expiry) || expiry * 1000 < Date.now()) return false;

  const expected = await sign(imageSecret(env), `${objectKey}:${expiry}`);
  return timingSafeEqual(expected, signature);
}
