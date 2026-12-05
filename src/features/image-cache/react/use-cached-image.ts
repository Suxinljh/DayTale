import { useEffect, useState } from "react";

import { useImageCache } from "./image-cache-context";
import type { ImageIntent } from "../core/types";

/**
 * How long a cache lookup may hold the image before the plain URL is used.
 * A lookup is normally a few milliseconds; this only fires when a browser's
 * storage is wedged, and losing the cache in that case is better than a blank
 * photo.
 */
const LOOKUP_TIMEOUT_MS = 1200;

export interface CachedImage {
  /** What the `<img>` should render: a Blob URL on a hit, else the signed URL. */
  src: string | undefined;
  /** True once the visible bitmap is a local copy, i.e. no network involved. */
  fromCache: boolean;
}

/**
 * Resolves the URL a photo component should render.
 *
 * Call sites keep handing over the same signed URL they always did; whether it
 * becomes a local Blob URL is decided here. When anything is off — signed out,
 * unfamiliar URL, storage unavailable, fetch failure — the original URL is
 * returned and the page behaves exactly as before the cache existed.
 */
export function useCachedImage(
  src: string | undefined,
  intent: ImageIntent = "browse",
): CachedImage {
  const { accountId, cache } = useImageCache();
  const [state, setState] = useState<CachedImage>(() => {
    const memory = src ? cache.peek(accountId, src, intent) : null;
    return { src: memory ?? undefined, fromCache: Boolean(memory) };
  });

  useEffect(() => {
    if (!src) {
      setState({ src: undefined, fromCache: false });
      return;
    }

    let cancelled = false;
    let release: (() => void) | null = null;

    // Show the network URL if storage never answers, so a photo is never
    // withheld because of a cache fault.
    const timeout = window.setTimeout(() => {
      if (!cancelled) setState({ src, fromCache: false });
    }, LOOKUP_TIMEOUT_MS);

    cache
      .resolve({ accountId, src, intent })
      .then((resolved) => {
        if (cancelled) {
          resolved.release();
          return;
        }
        window.clearTimeout(timeout);
        release = resolved.release;
        setState({
          src: resolved.src,
          fromCache: resolved.src !== src,
        });
      })
      .catch(() => {
        if (cancelled) return;
        window.clearTimeout(timeout);
        setState({ src, fromCache: false });
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      release?.();
    };
  }, [src, accountId, intent, cache]);

  return state;
}
