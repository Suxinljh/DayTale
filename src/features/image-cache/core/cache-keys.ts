import type { ImageIdentity, ImageVariant } from "./types";

/**
 * Object keys are fixed by Technical-Spec §11:
 * `albums/{albumId}/moments/{momentId}/(thumbnails|originals)/{assetId}.{ext}`
 *
 * Parsing the identity out of the signed URL keeps every call site untouched —
 * `FadeImage` only ever receives a URL. Anything that does not match is simply
 * not cacheable, which also covers future object layouts without a migration.
 */
const PATH_PATTERN =
  /^\/img\/albums\/([^/]+)\/moments\/([^/]+)\/(thumbnails|originals)\/([^/]+)\.[a-z0-9]+$/i;

const VARIANT_BY_FOLDER: Record<string, ImageVariant> = {
  thumbnails: "thumbnail",
  originals: "original",
};

export function parseImageUrl(url: string): ImageIdentity | null {
  let pathname: string;
  try {
    pathname = new URL(url, "https://image-cache.local").pathname;
  } catch {
    return null;
  }

  const match = PATH_PATTERN.exec(pathname);
  if (!match) return null;

  const [, albumId, momentId, folder, assetId] = match;
  const variant = VARIANT_BY_FOLDER[folder];
  if (!variant) return null;

  try {
    return {
      albumId: decodeURIComponent(albumId),
      momentId: decodeURIComponent(momentId),
      assetId: decodeURIComponent(assetId),
      variant,
    };
  } catch {
    return null;
  }
}

/**
 * The key mirrors the object path so a whole album or moment can be cleared by
 * prefix, and it deliberately omits `exp`/`sig`: a re-signed URL for the same
 * bytes must still hit the same entry.
 */
export function buildCacheKey(accountId: string, identity: ImageIdentity): string {
  return [
    "https://image-cache.local",
    accountId,
    identity.albumId,
    identity.momentId,
    identity.variant,
    identity.assetId,
  ].join("/");
}
