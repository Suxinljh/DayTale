import { and, count, desc, eq, inArray, isNull, like, lt, or, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { session, user } from "@db/auth-schema";
import { albums, assets, moments } from "@db/schema";
import type {
  AdminSessionSummary,
  AdminUserDetail,
  AdminUserSummary,
} from "@shared/types";
import { createAuth } from "@worker/auth/auth";
import { ApiError, notFound } from "@worker/lib/errors";
import { commitWithAudit } from "@worker/lib/audit";
import {
  adminUsersCursorSchema,
  decodeCursor,
  encodeCursor,
  parseLimit,
  type AdminUsersCursor,
} from "@worker/lib/pagination";
import type { Env } from "@worker/types";

interface CountMaps {
  albums: Map<string, number>;
  moments: Map<string, number>;
  photos: Map<string, number>;
}

/** One aggregate per dimension, grouped by owner, for the page's users only. */
async function countsFor(db: Database, userIds: string[]): Promise<CountMaps> {
  const result: CountMaps = { albums: new Map(), moments: new Map(), photos: new Map() };
  if (userIds.length === 0) return result;

  const [albumRows, momentRows, photoRows] = await Promise.all([
    db
      .select({ userId: albums.userId, value: count() })
      .from(albums)
      .where(and(inArray(albums.userId, userIds), isNull(albums.deletedAt)))
      .groupBy(albums.userId),
    db
      .select({ userId: albums.userId, value: count() })
      .from(moments)
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          inArray(albums.userId, userIds),
          isNull(moments.deletedAt),
          isNull(albums.deletedAt),
        ),
      )
      .groupBy(albums.userId),
    db
      .select({ userId: albums.userId, value: count() })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          inArray(albums.userId, userIds),
          isNull(assets.deletedAt),
          isNull(moments.deletedAt),
          isNull(albums.deletedAt),
        ),
      )
      .groupBy(albums.userId),
  ]);

  for (const row of albumRows) result.albums.set(row.userId, row.value);
  for (const row of momentRows) result.moments.set(row.userId, row.value);
  for (const row of photoRows) result.photos.set(row.userId, row.value);
  return result;
}

function toSummary(row: typeof user.$inferSelect, counts: CountMaps): AdminUserSummary {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt.getTime(),
    role: row.role ?? null,
    banned: Boolean(row.banned),
    banReason: row.banReason ?? null,
    banExpires: row.banExpires ? row.banExpires.getTime() : null,
    albumCount: counts.albums.get(row.id) ?? 0,
    momentCount: counts.moments.get(row.id) ?? 0,
    photoCount: counts.photos.get(row.id) ?? 0,
  };
}

export async function listUsers(
  db: Database,
  options: { limit?: string | null; cursor?: string | null; q?: string },
): Promise<{ items: AdminUserSummary[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 20);
  const cursor = decodeCursor<AdminUsersCursor>(options.cursor, adminUsersCursorSchema);
  const search = options.q?.trim();

  const filters = [
    search
      ? or(like(user.email, `%${search}%`), like(user.name, `%${search}%`))
      : undefined,
    cursor
      ? or(
          lt(user.createdAt, new Date(cursor.c)),
          and(eq(user.createdAt, new Date(cursor.c)), lt(user.id, cursor.i)),
        )
      : undefined,
  ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter));

  const rows = await db
    .select()
    .from(user)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(user.createdAt), desc(user.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const counts = await countsFor(
    db,
    page.map((row) => row.id),
  );
  const items = page.map((row) => toSummary(row, counts));

  const last = page.at(-1);
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({
            c: last.createdAt.getTime(),
            i: last.id,
          } satisfies AdminUsersCursor)
        : null,
  };
}

export async function getUserDetail(
  db: Database,
  userId: string,
): Promise<AdminUserDetail> {
  const row = await db.select().from(user).where(eq(user.id, userId)).get();
  if (!row) throw notFound("用户不存在。");

  const counts = await countsFor(db, [userId]);
  const [bytesRow, sessions] = await Promise.all([
    db
      .select({ bytes: sql<number>`coalesce(sum(${assets.size}), 0)` })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          eq(assets.status, "ready"),
          isNull(assets.deletedAt),
          isNull(moments.deletedAt),
          isNull(albums.deletedAt),
        ),
      ),
    // Session tokens are never selected: the console only needs liveness.
    db
      .select({
        id: session.id,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(desc(session.createdAt))
      .limit(20),
  ]);

  const sessionItems: AdminSessionSummary[] = sessions.map((item) => ({
    id: item.id,
    createdAt: item.createdAt.getTime(),
    expiresAt: item.expiresAt.getTime(),
    ipAddress: item.ipAddress ?? null,
    userAgent: item.userAgent ?? null,
  }));

  return {
    ...toSummary(row, counts),
    bytesUsed: Number(bytesRow[0]?.bytes ?? 0),
    sessions: sessionItems,
  };
}

/**
 * Better Auth errors are thrown as `APIError` with a status and a code. The
 * console only speaks the documented table, so they are translated instead of
 * leaking the plugin's own codes.
 */
function translateAuthError(error: unknown): never {
  const status = error as { status?: string; statusCode?: number } | null;
  const code = (error as { body?: { code?: string } } | null)?.body?.code;

  if (code === "USER_NOT_FOUND" || status?.status === "NOT_FOUND") {
    throw notFound("用户不存在。");
  }
  if (code === "YOU_CANNOT_BAN_YOURSELF" || code === "YOU_CANNOT_IMPERSONATE_ADMINS") {
    throw new ApiError(422, "INVALID_STATE", "不能对自己的账号执行该操作。");
  }
  if (status?.statusCode === 422 || status?.status === "BAD_REQUEST") {
    throw new ApiError(422, "INVALID_STATE", "该操作在账号当前状态下不被允许。");
  }

  throw new ApiError(500, "INTERNAL_ERROR", "账号操作失败。");
}

function assertNotSelf(actorUserId: string, targetUserId: string): void {
  if (actorUserId === targetUserId) {
    throw new ApiError(422, "INVALID_STATE", "不能对自己的账号执行该操作。");
  }
}

/** Audit is written after the plugin mutation; a failure is logged, not hidden. */
async function auditAfter(
  db: Database,
  entry: Parameters<typeof commitWithAudit>[2],
): Promise<void> {
  try {
    await commitWithAudit(db, [], entry);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "admin.audit_failed",
        action: entry.action,
        targetId: entry.targetId,
        message: error instanceof Error ? error.message : "Unknown error",
      }),
    );
  }
}

export async function banUser(
  env: Env,
  db: Database,
  headers: Headers,
  actorUserId: string,
  targetUserId: string,
  input: { reason?: string; expiresInDays?: number },
): Promise<void> {
  assertNotSelf(actorUserId, targetUserId);
  try {
    await createAuth(env).api.banUser({
      body: {
        userId: targetUserId,
        banReason: input.reason,
        banExpiresIn: input.expiresInDays
          ? input.expiresInDays * 24 * 60 * 60
          : undefined,
      },
      headers,
    });
  } catch (error) {
    translateAuthError(error);
  }

  await auditAfter(db, {
    actorUserId,
    action: "user.ban",
    targetType: "user",
    targetId: targetUserId,
    detail: {
      reason: input.reason ?? null,
      expiresInDays: input.expiresInDays ?? null,
    },
  });
}

export async function unbanUser(
  env: Env,
  db: Database,
  headers: Headers,
  actorUserId: string,
  targetUserId: string,
): Promise<void> {
  assertNotSelf(actorUserId, targetUserId);
  try {
    await createAuth(env).api.unbanUser({ body: { userId: targetUserId }, headers });
  } catch (error) {
    translateAuthError(error);
  }

  await auditAfter(db, {
    actorUserId,
    action: "user.unban",
    targetType: "user",
    targetId: targetUserId,
  });
}

export async function revokeUserSessions(
  env: Env,
  db: Database,
  headers: Headers,
  actorUserId: string,
  targetUserId: string,
): Promise<void> {
  assertNotSelf(actorUserId, targetUserId);
  try {
    await createAuth(env).api.revokeUserSessions({
      body: { userId: targetUserId },
      headers,
    });
  } catch (error) {
    translateAuthError(error);
  }

  await auditAfter(db, {
    actorUserId,
    action: "user.revoke_sessions",
    targetType: "user",
    targetId: targetUserId,
  });
}

export async function resetUserPassword(
  env: Env,
  db: Database,
  headers: Headers,
  actorUserId: string,
  targetUserId: string,
  newPassword: string,
): Promise<void> {
  assertNotSelf(actorUserId, targetUserId);
  const auth = createAuth(env);
  try {
    await auth.api.setUserPassword({
      body: { userId: targetUserId, newPassword },
      headers,
    });
    await auth.api.revokeUserSessions({ body: { userId: targetUserId }, headers });
  } catch (error) {
    translateAuthError(error);
  }

  // The password itself never reaches the audit detail.
  await auditAfter(db, {
    actorUserId,
    action: "user.reset_password",
    targetType: "user",
    targetId: targetUserId,
  });
}
