/** Which stored object a URL points at. Mirrors `object-keys.ts` on the Worker. */
export type ImageVariant = "thumbnail" | "original";

/** Why the image is on screen — decides whether an original may be cached. */
export type ImageIntent = "browse" | "view";

export interface ImageIdentity {
  albumId: string;
  momentId: string;
  assetId: string;
  variant: ImageVariant;
}

export interface CacheEntry {
  /** Synthetic cache key; never the signed URL, so re-signing still hits. */
  key: string;
  accountId: string;
  albumId: string;
  momentId: string;
  assetId: string;
  variant: ImageVariant;
  /** Reserved for a future mutable-asset model; always 1 today. */
  version: number;
  size: number;
  createdAt: number;
  lastAccessAt: number;
}
