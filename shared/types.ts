export interface AlbumSummary {
  id: string;
  title: string;
  description: string | null;
  coverAssetId: string | null;
  coverUrl: string | null;
  /** Signed photos for the stacked cover: the first photo of each earliest moment. */
  coverImages: string[];
  momentCount: number;
  photoCount: number;
  createdAt: number;
  updatedAt: number;
  featured: boolean;
}

export interface AlbumDetail extends AlbumSummary {
  /** True when the album has no moments yet (empty-state copy). */
  isEmpty: boolean;
}

export interface MomentSummary {
  id: string;
  albumId: string;
  title: string;
  description: string | null;
  /** `YYYY-MM-DD` chosen by the user — the timeline sort key. */
  eventDate: string;
  coverAssetId: string | null;
  coverUrl: string | null;
  /** Signed photos for the stacked cover: the first three of this moment. */
  coverImages: string[];
  /** Natural pixel size of the cover asset, so the strip can reserve its ratio. */
  coverWidth: number | null;
  coverHeight: number | null;
  photoCount: number;
  status: "draft" | "active" | "deleting";
  createdAt: number;
  updatedAt: number;
}

export interface MomentDetail extends MomentSummary {
  albumTitle: string;
}

/** Keyset page returned by every list endpoint. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface LibraryTotals {
  albums: number;
  moments: number;
  photos: number;
}

export interface AlbumPage extends Page<AlbumSummary> {
  /** Present on the first page only. */
  totals: LibraryTotals | null;
}

export interface AssetView {
  id: string;
  momentId: string;
  filename: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  takenAt: number | null;
  thumbnailUrl: string | null;
  originalUrl: string | null;
}

export interface UploadIntent {
  clientId: string;
  assetId: string;
  originalUploadUrl: string;
  thumbnailUploadUrl: string | null;
  expiresAt: number;
}

export interface StorageStats {
  photoCount: number;
  bytesUsed: number;
  /** Per-account ceiling in bytes; the settings page shows used / limit. */
  bytesLimit: number;
  /**
   * Uploads that are reserved against the quota but not visible yet. Shown
   * separately so "已用空间" stays the honest size of published photos while a
   * half-finished batch is still accounted for.
   */
  pendingPhotoCount: number;
  pendingBytes: number;
}

export interface SettingsPayload {
  featuredAlbumId: string | null;
  storage: StorageStats;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ApiResponse<T> {
  data: T;
  meta?: Record<string, unknown>;
}
