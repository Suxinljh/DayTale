import type { DeploymentCommit } from "./schemas/deployment";
import type { TrashRootType } from "./schemas/trash";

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
  /**
   * Trash does NOT count against the quota (deleting frees space immediately);
   * these numbers only tell the user what a purge would reclaim from R2.
   */
  trashItemCount: number;
  trashPhotoCount: number;
  trashBytes: number;
}

/** One deletion root in the trash: an album, a moment or a single photo. */
export interface TrashItem {
  type: TrashRootType;
  id: string;
  /** Album/moment title, or the photo's filename. */
  title: string;
  /** Signed thumbnail of the root's first ready photo; null when none. */
  thumbnailUrl: string | null;
  /** Cascade-deleted moments inside an album root; 0 for other types. */
  momentCount: number;
  photoCount: number;
  bytes: number;
  deletedAt: number;
  /** When the automatic purge becomes eligible (deletedAt + retention). */
  expiresAt: number;
}

export interface EmptyTrashResult {
  /** Roots purged by this call (bounded per request). */
  purged: number;
  /** Roots still in the trash; the client keeps calling until 0. */
  remaining: number;
}

/** How a moment's photos are laid out: overview grid or filmstrip. */
export type PhotoLayout = "grid" | "timeline";

export interface SettingsPayload {
  featuredAlbumId: string | null;
  /** The account's default; the gallery toggle overrides it for one visit. */
  photoLayout: PhotoLayout;
  storage: StorageStats;
}

/**
 * `/app/latest` — the newest published Android build. Public and per-user-free:
 * the side-load channel only ever exposes a version number and an installable
 * package, both of which the whole world may read.
 */
export interface AppRelease {
  versionCode: number;
  versionName: string;
  /** Changelog, plain text with newlines; null when the build shipped without one. */
  notes: string | null;
  size: number;
  sha256: string;
  /** Name the browser saves the APK under (`DayTale-Android-release-<version>.apk`). */
  fileName: string;
  /** Versioned download URL, so a cached link never points at another build. */
  url: string;
  publishedAt: number;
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

/** ------------------------------------------------------------------ */
/** Admin console (Admin Console PRD §8).                               */
/** ------------------------------------------------------------------ */

export interface AdminTrendPoint {
  /** `YYYY-MM-DD` */
  day: string;
  uploads: number;
  signups: number;
}

export interface AdminCleanupRun {
  id: string;
  startedAt: number;
  finishedAt: number;
  status: "ok" | "partial" | "failed";
  /** Per-stage { processed, failed } counts, parsed from the stored JSON. */
  stats: Record<string, { processed: number; failed: number }>;
  errorSummary: string | null;
}

export interface AdminOverview {
  users: { total: number; newLast7Days: number };
  content: { albums: number; moments: number; photos: number };
  storage: { bytesUsed: number; orphanJobs: number };
  cleanup: {
    pending: number;
    processing: number;
    failed: number;
    staleDrafts: number;
    lastRun: AdminCleanupRun | null;
  };
  trend: AdminTrendPoint[];
}

export interface AdminSessionSummary {
  id: string;
  createdAt: number;
  expiresAt: number;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  createdAt: number;
  role: string | null;
  banned: boolean;
  banReason: string | null;
  banExpires: number | null;
  albumCount: number;
  momentCount: number;
  photoCount: number;
}

export interface AdminUserDetail extends AdminUserSummary {
  bytesUsed: number;
  sessions: AdminSessionSummary[];
}

export interface AdminDeletionJob {
  id: string;
  objectKey: string;
  assetId: string | null;
  status: "pending" | "processing" | "failed" | "done";
  attemptCount: number;
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface AdminAuditLog {
  id: string;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string | null;
  detail: Record<string, unknown> | null;
  createdAt: number;
}

export interface AdminDeployment {
  id: string;
  version: string;
  workerVersionId: string | null;
  deployedAt: number;
  headSha: string | null;
  commits: DeploymentCommit[];
}

export interface AdminAlbumView {
  id: string;
  userId: string;
  userEmail: string;
  title: string;
  momentCount: number;
  photoCount: number;
  coverUrl: string | null;
  deletedAt: number | null;
  createdAt: number;
}

export interface AdminMomentView {
  id: string;
  albumId: string;
  userId: string;
  title: string;
  eventDate: string;
  status: string;
  photoCount: number;
  deletedAt: number | null;
  createdAt: number;
}

export interface AdminAssetView {
  id: string;
  momentId: string;
  userId: string;
  filename: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  status: string;
  deletedAt: number | null;
  createdAt: number;
  thumbnailUrl: string | null;
}

export interface AdminStorageObject {
  key: string;
  size: number;
  uploadedAt: number | null;
}

export interface AdminReconcileResult {
  scanned: number;
  nextCursor: string | null;
  orphans: AdminStorageObject[];
}

export interface AdminMissingRef {
  assetId: string;
  key: string;
  kind: "original" | "thumbnail";
}

export interface AdminMissingResult {
  nextCursor: string | null;
  missing: AdminMissingRef[];
}

export interface AdminSystemInfo {
  upload: { maxBytes: number; maxFiles: number };
  urls: { accessTtlSeconds: number; uploadTtlSeconds: number };
  drafts: { retentionDays: number };
  queue: { cronSchedule: string };
  rateLimits: { read: number; write: number; upload: number; admin: number };
  build: { commit: string | null; builtAt: string | null };
}
