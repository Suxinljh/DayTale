/**
 * One place for query keys so a list cache and an infinite list cache can never
 * collide: `["albums"]` is the invalidation prefix, the two leaf keys below are
 * the flat switcher list and the paginated albums page.
 */
export const queryKeys = {
  albums: ["albums"] as const,
  albumList: ["albums", "list"] as const,
  albumAll: ["albums", "all"] as const,
  album: (albumId: string) => ["album", albumId] as const,
  albumTimeline: (albumId: string) => ["album", albumId, "timeline"] as const,
  moment: (momentId: string) => ["moment", momentId] as const,
  momentAssets: (momentId: string) => ["moment", momentId, "assets"] as const,
  settings: ["settings"] as const,
  /** Public release manifest: one entry, shared by every user on the device. */
  appRelease: ["app-release", "latest"] as const,
  trash: ["trash"] as const,
  /** Local-only data: one entry per account, never refetched for the other. */
  imageCacheStats: (accountId: string | null) =>
    ["image-cache", accountId ?? "anonymous"] as const,
};
