import { and, desc, eq, gte, lt, lte, or } from "drizzle-orm";

import type { Database } from "@db/client";
import { adminAuditLogs } from "@db/schema";
import type { AdminAuditLog } from "@shared/types";
import {
  adminAuditCursorSchema,
  decodeCursor,
  encodeCursor,
  parseLimit,
  type AdminAuditCursor,
} from "@worker/lib/pagination";

function parseDetail(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export interface ListAuditOptions {
  limit?: string | null;
  cursor?: string | null;
  action?: string;
  targetType?: AdminAuditLog["targetType"];
  from?: number;
  to?: number;
}

/** Append-only audit list, newest first (PRD §5.4). */
export async function listAuditLogs(
  db: Database,
  options: ListAuditOptions,
): Promise<{ items: AdminAuditLog[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 50);
  const cursor = decodeCursor<AdminAuditCursor>(options.cursor, adminAuditCursorSchema);

  const filters = [
    options.action ? eq(adminAuditLogs.action, options.action) : undefined,
    options.targetType ? eq(adminAuditLogs.targetType, options.targetType) : undefined,
    options.from ? gte(adminAuditLogs.createdAt, options.from) : undefined,
    options.to ? lte(adminAuditLogs.createdAt, options.to) : undefined,
    cursor
      ? or(
          lt(adminAuditLogs.createdAt, cursor.s),
          and(eq(adminAuditLogs.createdAt, cursor.s), lt(adminAuditLogs.id, cursor.i)),
        )
      : undefined,
  ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter));

  const rows = await db
    .select()
    .from(adminAuditLogs)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const items = (hasMore ? rows.slice(0, limit) : rows).map((row) => ({
    id: row.id,
    actorUserId: row.actorUserId,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    detail: parseDetail(row.detail),
    createdAt: row.createdAt,
  }));

  const last = items.at(-1);
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({ s: last.createdAt, i: last.id } satisfies AdminAuditCursor)
        : null,
  };
}
