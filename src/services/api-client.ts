import type {
  AlbumPage,
  AlbumSummary,
  AppRelease,
  AssetView,
  EmptyTrashResult,
  LibraryTotals,
  MomentDetail,
  MomentSummary,
  Page,
  PhotoLayout,
  SettingsPayload,
  StorageStats,
  TrashItem,
  UploadIntent,
} from "@shared/types";
import type { AccessUrlsInput } from "@shared/schemas/asset";
import type { CreateAlbumInput, UpdateAlbumInput } from "@shared/schemas/album";
import type { CreateMomentInput, UpdateMomentInput } from "@shared/schemas/moment";
import type { TrashRootType } from "@shared/schemas/trash";

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

/** Every read accepts the AbortSignal React Query hands its `queryFn`. */
interface RequestOptions {
  signal?: AbortSignal;
}

interface PageOptions extends RequestOptions {
  limit?: number;
  cursor?: string;
}

interface PageMeta {
  nextCursor?: string | null;
  totals?: LibraryTotals;
}

async function requestEnvelope<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ data: T; meta: PageMeta }> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });

  const payload = (await response.json().catch(() => null)) as {
    data?: T;
    meta?: PageMeta;
    error?: { code?: string; message?: string; details?: unknown };
  } | null;

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      payload?.error?.code ?? "UNKNOWN_ERROR",
      payload?.error?.message ?? "出了点问题。",
      payload?.error?.details,
    );
  }

  return { data: payload?.data as T, meta: payload?.meta ?? {} };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  return (await requestEnvelope<T>(path, init)).data;
}

async function requestPage<T>(path: string, init: RequestInit = {}): Promise<Page<T>> {
  const { data, meta } = await requestEnvelope<T[]>(path, init);
  return { items: data ?? [], nextCursor: meta.nextCursor ?? null };
}

async function requestAlbumPage(
  path: string,
  init: RequestInit = {},
): Promise<AlbumPage> {
  const { data, meta } = await requestEnvelope<AlbumSummary[]>(path, init);
  return {
    items: data ?? [],
    nextCursor: meta.nextCursor ?? null,
    totals: meta.totals ?? null,
  };
}

function withQuery(path: string, options: { limit?: number; cursor?: string }): string {
  const search = new URLSearchParams();
  if (options.limit) search.set("limit", String(options.limit));
  if (options.cursor) search.set("cursor", options.cursor);
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

const body = (value: unknown) => JSON.stringify(value);

export const api = {
  albums: {
    list: (options: PageOptions = {}) =>
      requestAlbumPage(withQuery("/api/albums", options), { signal: options.signal }),
    get: (albumId: string, options: RequestOptions = {}) =>
      request<AlbumSummary>(`/api/albums/${albumId}`, { signal: options.signal }),
    create: (input: CreateAlbumInput) =>
      request<AlbumSummary>("/api/albums", { method: "POST", body: body(input) }),
    update: (albumId: string, input: UpdateAlbumInput) =>
      request<AlbumSummary>(`/api/albums/${albumId}`, {
        method: "PATCH",
        body: body(input),
      }),
    remove: (albumId: string) =>
      request<{ id: string }>(`/api/albums/${albumId}`, { method: "DELETE" }),
    feature: (albumId: string) =>
      request<{ featuredAlbumId: string }>(`/api/albums/${albumId}/feature`, {
        method: "POST",
      }),
    unfeature: (albumId: string) =>
      request<{ featuredAlbumId: null }>(`/api/albums/${albumId}/feature`, {
        method: "DELETE",
      }),
    timeline: (albumId: string, options: PageOptions = {}) =>
      requestPage<MomentSummary>(withQuery(`/api/albums/${albumId}/moments`, options), {
        signal: options.signal,
      }),
    createDraft: (albumId: string, input: CreateMomentInput) =>
      request<{ momentId: string; status: "draft" }>(
        `/api/albums/${albumId}/moments/drafts`,
        { method: "POST", body: body(input) },
      ),
  },
  moments: {
    get: (momentId: string, options: RequestOptions = {}) =>
      request<MomentDetail>(`/api/moments/${momentId}`, { signal: options.signal }),
    update: (momentId: string, input: UpdateMomentInput) =>
      request<MomentDetail>(`/api/moments/${momentId}`, {
        method: "PATCH",
        body: body(input),
      }),
    remove: (momentId: string) =>
      request<{ id: string }>(`/api/moments/${momentId}`, { method: "DELETE" }),
    publish: (momentId: string) =>
      request<MomentDetail>(`/api/moments/${momentId}/publish`, { method: "POST" }),
    assets: (momentId: string, options: PageOptions = {}) =>
      requestPage<AssetView>(withQuery(`/api/moments/${momentId}/assets`, options), {
        signal: options.signal,
      }),
    createUploadIntents: (momentId: string, files: unknown[]) =>
      request<UploadIntent[]>(`/api/moments/${momentId}/assets/upload-intents`, {
        method: "POST",
        body: body({ files }),
      }),
  },
  assets: {
    complete: (assetId: string) =>
      request<AssetView>(`/api/assets/${assetId}/complete`, { method: "POST" }),
    retry: (assetId: string) =>
      request<UploadIntent>(`/api/assets/${assetId}/retry-upload`, { method: "POST" }),
    accessUrls: (input: AccessUrlsInput) =>
      request<Record<string, string>>("/api/assets/access-urls", {
        method: "POST",
        body: body(input),
      }),
    remove: (assetId: string) =>
      request<{ id: string }>(`/api/assets/${assetId}`, { method: "DELETE" }),
  },
  trash: {
    list: (options: PageOptions = {}) =>
      requestPage<TrashItem>(withQuery("/api/trash", options), {
        signal: options.signal,
      }),
    restore: (type: TrashRootType, id: string) =>
      request<{ id: string; restored: true }>(`/api/trash/${type}/${id}/restore`, {
        method: "POST",
      }),
    remove: (type: TrashRootType, id: string) =>
      request<{ id: string; purged: true }>(`/api/trash/${type}/${id}`, {
        method: "DELETE",
      }),
    empty: () => request<EmptyTrashResult>("/api/trash/empty", { method: "POST" }),
  },
  settings: {
    get: (options: RequestOptions = {}) =>
      request<SettingsPayload>("/api/settings", { signal: options.signal }),
    update: (input: { featuredAlbumId?: string | null; photoLayout?: PhotoLayout }) =>
      request<SettingsPayload>("/api/settings", { method: "PATCH", body: body(input) }),
    storage: (options: RequestOptions = {}) =>
      request<StorageStats>("/api/settings/storage", { signal: options.signal }),
    security: (options: RequestOptions = {}) =>
      request<{ passwordSet: boolean }>("/api/settings/security", {
        signal: options.signal,
      }),
    setPassword: (input: { newPassword: string }) =>
      request<{ passwordSet: boolean }>("/api/settings/password", {
        method: "POST",
        body: body(input),
      }),
    changePassword: (input: {
      currentPassword: string;
      newPassword: string;
      revokeOtherSessions?: boolean;
    }) =>
      request<{ passwordSet: boolean }>("/api/settings/password/change", {
        method: "POST",
        body: body(input),
      }),
  },
  /**
   * The side-load channel lives outside `/api` and needs no session: the same
   * endpoint the Android updater reads is what the settings page links to, so
   * the browser always gets whatever build is currently published.
   */
  releases: {
    latest: (options: RequestOptions = {}) =>
      request<AppRelease | null>("/app/latest", { signal: options.signal }),
  },
};
