import type {
  AlbumSummary,
  AssetView,
  MomentDetail,
  MomentSummary,
  SettingsPayload,
  StorageStats,
  UploadIntent,
} from "@shared/types";
import type { AccessUrlsInput } from "@shared/schemas/asset";
import type { CreateAlbumInput, UpdateAlbumInput } from "@shared/schemas/album";
import type { CreateMomentInput, UpdateMomentInput } from "@shared/schemas/moment";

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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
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

  return payload?.data as T;
}

const body = (value: unknown) => JSON.stringify(value);

export const api = {
  albums: {
    list: () => request<AlbumSummary[]>("/api/albums"),
    get: (albumId: string) => request<AlbumSummary>(`/api/albums/${albumId}`),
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
    timeline: (albumId: string) =>
      request<MomentSummary[]>(`/api/albums/${albumId}/moments`),
    createDraft: (albumId: string, input: CreateMomentInput) =>
      request<{ momentId: string; status: "draft" }>(
        `/api/albums/${albumId}/moments/drafts`,
        { method: "POST", body: body(input) },
      ),
  },
  moments: {
    get: (momentId: string) => request<MomentDetail>(`/api/moments/${momentId}`),
    update: (momentId: string, input: UpdateMomentInput) =>
      request<MomentDetail>(`/api/moments/${momentId}`, {
        method: "PATCH",
        body: body(input),
      }),
    remove: (momentId: string) =>
      request<{ id: string }>(`/api/moments/${momentId}`, { method: "DELETE" }),
    publish: (momentId: string) =>
      request<MomentDetail>(`/api/moments/${momentId}/publish`, { method: "POST" }),
    assets: (momentId: string) => request<AssetView[]>(`/api/moments/${momentId}/assets`),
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
  settings: {
    get: () => request<SettingsPayload>("/api/settings"),
    update: (input: { featuredAlbumId: string | null }) =>
      request<SettingsPayload>("/api/settings", { method: "PATCH", body: body(input) }),
    storage: () => request<StorageStats>("/api/settings/storage"),
    security: () => request<{ passwordSet: boolean }>("/api/settings/security"),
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
};
