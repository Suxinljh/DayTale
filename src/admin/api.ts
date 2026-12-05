import type {
  AdminAlbumView,
  AdminAssetView,
  AdminAuditLog,
  AdminCleanupRun,
  AdminDeletionJob,
  AdminDeployment,
  AdminMissingResult,
  AdminMomentView,
  AdminOverview,
  AdminReconcileResult,
  AdminSystemInfo,
  AdminUserDetail,
  AdminUserSummary,
  Page,
} from "@shared/types";

/**
 * Console API client. Same envelope/error contract as the product client, kept
 * separate so the admin bundle never imports product feature code.
 */
export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

interface PageMeta {
  nextCursor?: string | null;
  count?: number;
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
    error?: { code?: string; message?: string };
  } | null;

  if (!response.ok) {
    throw new AdminApiError(
      response.status,
      payload?.error?.code ?? "UNKNOWN_ERROR",
      payload?.error?.message ?? "出了点问题。",
    );
  }

  return { data: payload?.data as T, meta: payload?.meta ?? {} };
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await requestEnvelope<T>(path, { signal })).data;
}

async function page<T>(path: string, signal?: AbortSignal): Promise<Page<T>> {
  const { data, meta } = await requestEnvelope<T[]>(path, { signal });
  return { items: data ?? [], nextCursor: meta.nextCursor ?? null };
}

async function send<T>(
  path: string,
  method: "POST" | "DELETE",
  body?: unknown,
): Promise<T> {
  return (
    await requestEnvelope<T>(path, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  ).data;
}

function query(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === false)
      continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const adminApi = {
  overview: (signal?: AbortSignal) => get<AdminOverview>("/api/admin/overview", signal),
  systemInfo: (signal?: AbortSignal) =>
    get<AdminSystemInfo>("/api/admin/system-info", signal),

  users: (
    params: { q?: string; cursor?: string | null; limit?: number },
    signal?: AbortSignal,
  ) => page<AdminUserSummary>(`/api/admin/users${query(params)}`, signal),
  user: (userId: string, signal?: AbortSignal) =>
    get<AdminUserDetail>(`/api/admin/users/${userId}`, signal),
  ban: (userId: string, input: { reason?: string; expiresInDays?: number }) =>
    send(`/api/admin/users/${userId}/ban`, "POST", input),
  unban: (userId: string) => send(`/api/admin/users/${userId}/unban`, "POST"),
  revokeSessions: (userId: string) =>
    send(`/api/admin/users/${userId}/revoke-sessions`, "POST"),
  resetPassword: (userId: string, newPassword: string) =>
    send(`/api/admin/users/${userId}/reset-password`, "POST", { newPassword }),

  albums: (
    params: {
      userId?: string;
      q?: string;
      includeDeleted?: boolean;
      cursor?: string | null;
    },
    signal?: AbortSignal,
  ) => page<AdminAlbumView>(`/api/admin/albums${query(params)}`, signal),
  moments: (
    params: { albumId: string; includeDeleted?: boolean; cursor?: string | null },
    signal?: AbortSignal,
  ) => page<AdminMomentView>(`/api/admin/moments${query(params)}`, signal),
  assets: (
    params: { momentId: string; includeDeleted?: boolean; cursor?: string | null },
    signal?: AbortSignal,
  ) => page<AdminAssetView>(`/api/admin/assets${query(params)}`, signal),
  deleteAlbum: (albumId: string) => send(`/api/admin/albums/${albumId}`, "DELETE"),
  restoreAlbum: (albumId: string) => send(`/api/admin/albums/${albumId}/restore`, "POST"),
  deleteMoment: (momentId: string) => send(`/api/admin/moments/${momentId}`, "DELETE"),
  restoreMoment: (momentId: string) =>
    send(`/api/admin/moments/${momentId}/restore`, "POST"),
  deleteAsset: (assetId: string) => send(`/api/admin/assets/${assetId}`, "DELETE"),
  restoreAsset: (assetId: string) => send(`/api/admin/assets/${assetId}/restore`, "POST"),

  jobs: (params: { status?: string; cursor?: string | null }, signal?: AbortSignal) =>
    page<AdminDeletionJob>(`/api/admin/deletion-jobs${query(params)}`, signal),
  retryJob: (jobId: string) => send(`/api/admin/deletion-jobs/${jobId}/retry`, "POST"),
  cleanupRuns: (signal?: AbortSignal) =>
    page<AdminCleanupRun>("/api/admin/cleanup-runs", signal),
  deployments: (params: { cursor?: string | null }, signal?: AbortSignal) =>
    page<AdminDeployment>(`/api/admin/deployments${query(params)}`, signal),

  reconcile: (cursor?: string | null) =>
    send<AdminReconcileResult>("/api/admin/storage/reconcile", "POST", {
      cursor: cursor ?? undefined,
    }),
  missingRefs: (cursor?: string | null) =>
    send<AdminMissingResult>("/api/admin/storage/missing-refs", "POST", {
      cursor: cursor ?? undefined,
    }),
  enqueueOrphans: (keys: string[]) =>
    send<{ enqueued: number; skipped: number }>(
      "/api/admin/storage/orphans/enqueue",
      "POST",
      { keys },
    ),

  auditLogs: (
    params: { action?: string; targetType?: string; cursor?: string | null },
    signal?: AbortSignal,
  ) => page<AdminAuditLog>(`/api/admin/audit-logs${query(params)}`, signal),
};
