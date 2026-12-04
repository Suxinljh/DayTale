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
