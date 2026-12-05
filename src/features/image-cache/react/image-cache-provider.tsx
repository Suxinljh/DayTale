import { useEffect, useMemo, type ReactNode } from "react";

import { authClient } from "@/lib/auth-client";

import { imageCache } from "../core/cache-manager";
import { ImageCacheContext } from "./image-cache-context";

/**
 * Supplies the account the cache is namespaced by.
 *
 * The id comes from the verified session only. It is never persisted or read
 * from storage, so a stale id cannot outlive the session that produced it.
 */
export function ImageCacheProvider({ children }: { children: ReactNode }) {
  const { data: session } = authClient.useSession();
  const accountId = session?.user?.id ?? null;

  const value = useMemo(() => ({ accountId, cache: imageCache }), [accountId]);

  /**
   * Sweeps bytes left by an account that signed out without a successful
   * cleanup (closed tab, crashed browser). Runs once per known account, after
   * the page has settled so it never competes with the first photos.
   */
  useEffect(() => {
    if (!accountId) return;

    const timer = window.setTimeout(() => {
      void imageCache.purgeForeignAccounts(accountId).catch(() => undefined);
    }, 5000);

    return () => window.clearTimeout(timer);
  }, [accountId]);

  return (
    <ImageCacheContext.Provider value={value}>{children}</ImageCacheContext.Provider>
  );
}
