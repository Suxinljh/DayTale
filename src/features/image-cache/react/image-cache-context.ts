import { createContext, useContext } from "react";

import { imageCache, type CacheManager } from "../core/cache-manager";

export interface ImageCacheContextValue {
  /** `null` while signed out — every cache path is bypassed then. */
  accountId: string | null;
  cache: CacheManager;
}

export const ImageCacheContext = createContext<ImageCacheContextValue>({
  accountId: null,
  cache: imageCache,
});

export function useImageCache(): ImageCacheContextValue {
  return useContext(ImageCacheContext);
}
