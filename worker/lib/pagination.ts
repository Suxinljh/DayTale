import { z } from "zod";

import { ApiError } from "@worker/lib/errors";

/**
 * Keyset pagination shared by every list endpoint.
 *
 * The cursor is opaque to the client on purpose: it carries the full sort key
 * of the last row, so a page boundary stays correct even when many rows share
 * the same timestamp (`updatedAt` ties are common after a batch update).
 */
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export function parseLimit(
  raw: string | null | undefined,
  fallback: number = DEFAULT_PAGE_SIZE,
): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), MAX_PAGE_SIZE);
}

export type CursorPayload = Record<string, string | number>;

export function encodeCursor(payload: CursorPayload): string {
  const base64 = btoa(JSON.stringify(payload));
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * A malformed cursor is a client error, not an empty page: silently restarting
 * from the first page would make an infinite list loop forever.
 */
export function decodeCursor<T>(
  raw: string | null | undefined,
  schema: z.ZodType<T>,
): T | undefined {
  if (!raw) return undefined;

  try {
    const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const parsed = schema.safeParse(JSON.parse(atob(padded)));
    if (parsed.success) return parsed.data;
  } catch {
    // Falls through to the 400 below.
  }

  throw new ApiError(400, "VALIDATION_ERROR", "分页游标无效。");
}

export const albumsCursorSchema = z.object({
  /** albums.updated_at */
  u: z.number().int(),
  /** albums.id — tie-breaker for identical timestamps */
  i: z.string().min(1),
});

export const momentsCursorSchema = z.object({
  /** moments.event_date */
  d: z.string().min(1),
  /** moments.sort_order */
  s: z.number().int(),
  /** moments.created_at */
  c: z.number().int(),
  /** moments.id */
  i: z.string().min(1),
});

export const assetsCursorSchema = z.object({
  /** assets.sort_order */
  s: z.number().int(),
  /** assets.created_at */
  c: z.number().int(),
  /** assets.id */
  i: z.string().min(1),
});

export type AlbumsCursor = z.infer<typeof albumsCursorSchema>;
export type MomentsCursor = z.infer<typeof momentsCursorSchema>;
export type AssetsCursor = z.infer<typeof assetsCursorSchema>;

/** Trash list: roots of all three kinds ordered by (deleted_at, id) desc. */
export const trashCursorSchema = z.object({
  /** deleted_at of the last root on the previous page */
  d: z.number().int(),
  /** root id — tie-breaker for identical timestamps */
  i: z.string().min(1),
});

export type TrashCursor = z.infer<typeof trashCursorSchema>;

/** Admin console lists (Admin Console PRD §8). All sort newest-first. */
export const adminUsersCursorSchema = z.object({
  /** user.created_at (ms) */
  c: z.number().int(),
  /** user.id — tie-breaker */
  i: z.string().min(1),
});

export const adminJobsCursorSchema = z.object({
  /** storage_deletion_jobs.next_attempt_at */
  n: z.number().int(),
  /** id */
  i: z.string().min(1),
});

export const adminRunsCursorSchema = z.object({
  /** cleanup_runs.started_at */
  s: z.number().int(),
  /** id */
  i: z.string().min(1),
});

export const adminAuditCursorSchema = z.object({
  /** admin_audit_logs.created_at */
  s: z.number().int(),
  /** id */
  i: z.string().min(1),
});

export const deploymentsCursorSchema = z.object({
  /** deployments.deployed_at */
  d: z.number().int(),
  /** id */
  i: z.string().min(1),
});

export type AdminUsersCursor = z.infer<typeof adminUsersCursorSchema>;
export type AdminJobsCursor = z.infer<typeof adminJobsCursorSchema>;
export type AdminRunsCursor = z.infer<typeof adminRunsCursorSchema>;
export type AdminAuditCursor = z.infer<typeof adminAuditCursorSchema>;
export type DeploymentsCursor = z.infer<typeof deploymentsCursorSchema>;

/** Cross-user content lists: rows are ordered by (created_at, id) desc. */
export const adminContentCursorSchema = z.object({
  c: z.number().int(),
  i: z.string().min(1),
});

export type AdminContentCursor = z.infer<typeof adminContentCursorSchema>;
