import { and, count, desc, eq, inArray, isNull, like, lt, or, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { user } from "@db/auth-schema";
import { albums, assets, moments, storageDeletionJobs } from "@db/schema";
import type { AdminAlbumView, AdminAssetView, AdminMomentView } from "@shared/types";
import { commitWithAudit } from "@worker/lib/audit";
import { chunk, selectInChunks } from "@worker/lib/db-chunks";
import { ApiError, notFound } from "@worker/lib/errors";
import {
  adminContentCursorSchema,
  decodeCursor,
  encodeCursor,
  parseLimit,
  type AdminContentCursor,
} from "@worker/lib/pagination";
import { numberFromEnv } from "@worker/lib/validate";
import { buildAlbumPurgeStatements } from "@worker/services/album.service";
import { buildMomentPurgeStatements } from "@worker/services/moment.service";
import { buildAssetPurgeStatements } from "@worker/services/photo.service";
import { buildImageUrl } from "@worker/storage/image-url";
import type { Env } from "@worker/types";

interface PageOptions {
  limit?: string | null;
  cursor?: string | null;
  includeDeleted?: boolean;
}

function nextCursorFor(
  rows: { createdAt: number; id: string }[],
  hasMore: boolean,
): string | null {
  const last = rows.at(-1);
  if (!hasMore || !last) return null;
  return encodeCursor({ c: last.createdAt, i: last.id } satisfies AdminContentCursor);
}

/**
 * Cross-user album list (PRD §5.5). Read-only: this is the console's entry
 * point into someone else's content, so it never exposes storage keys, only a
 * signed cover URL.
 */
export async function listAdminAlbums(
  env: Env,
  db: Database,
  options: PageOptions & { userId?: string; q?: string },
): Promise<{ items: AdminAlbumView[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 30);
  const cursor = decodeCursor<AdminContentCursor>(
    options.cursor,
    adminContentCursorSchema,
  );
  const search = options.q?.trim();

  const filters = [
    options.userId ? eq(albums.userId, options.userId) : undefined,
    options.includeDeleted ? undefined : isNull(albums.deletedAt),
    search ? like(albums.title, `%${search}%`) : undefined,
    cursor
      ? or(
          lt(albums.createdAt, cursor.c),
          and(eq(albums.createdAt, cursor.c), lt(albums.id, cursor.i)),
        )
      : undefined,
  ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter));

  const rows = await db
    .select({ album: albums, email: user.email })
    .from(albums)
    .innerJoin(user, eq(albums.userId, user.id))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(albums.createdAt), desc(albums.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const ids = page.map((row) => row.album.id);

  const [momentCounts, photoCounts, covers] = ids.length
    ? await Promise.all([
        db
          .select({ albumId: moments.albumId, value: count() })
          .from(moments)
          .where(and(inArray(moments.albumId, ids), isNull(moments.deletedAt)))
          .groupBy(moments.albumId),
        db
          .select({ albumId: moments.albumId, value: count() })
          .from(assets)
          .innerJoin(moments, eq(assets.momentId, moments.id))
          .where(
            and(
              inArray(moments.albumId, ids),
              isNull(assets.deletedAt),
              isNull(moments.deletedAt),
            ),
          )
          .groupBy(moments.albumId),
        db
          .select({
            id: assets.id,
            thumbnailKey: assets.thumbnailKey,
            originalKey: assets.originalKey,
          })
          .from(assets)
          .innerJoin(moments, eq(assets.momentId, moments.id))
          .where(
            and(
              inArray(moments.albumId, ids),
              eq(assets.status, "ready"),
              isNull(assets.deletedAt),
            ),
          )
          .limit(ids.length * 4),
      ])
    : [[], [], []];

  const momentMap = new Map(momentCounts.map((row) => [row.albumId, row.value]));
  const photoMap = new Map(photoCounts.map((row) => [row.albumId, row.value]));
  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);

  const items: AdminAlbumView[] = await Promise.all(
    page.map(async (row) => {
      const coverId = row.album.coverAssetId;
      const cover = coverId ? covers.find((item) => item.id === coverId) : undefined;
      return {
        id: row.album.id,
        userId: row.album.userId,
        userEmail: row.email,
        title: row.album.title,
        momentCount: momentMap.get(row.album.id) ?? 0,
        photoCount: photoMap.get(row.album.id) ?? 0,
        coverUrl: cover
          ? await buildImageUrl(env, cover.thumbnailKey ?? cover.originalKey, ttl)
          : null,
        deletedAt: row.album.deletedAt,
        createdAt: row.album.createdAt,
      };
    }),
  );

  return {
    items,
    nextCursor: nextCursorFor(
      page.map((row) => ({ createdAt: row.album.createdAt, id: row.album.id })),
      hasMore,
    ),
  };
}

export async function listAdminMoments(
  db: Database,
  options: PageOptions & { albumId: string },
): Promise<{ items: AdminMomentView[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 50);
  const cursor = decodeCursor<AdminContentCursor>(
    options.cursor,
    adminContentCursorSchema,
  );

  const filters = [
    eq(moments.albumId, options.albumId),
    options.includeDeleted ? undefined : isNull(moments.deletedAt),
    cursor
      ? or(
          lt(moments.createdAt, cursor.c),
          and(eq(moments.createdAt, cursor.c), lt(moments.id, cursor.i)),
        )
      : undefined,
  ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter));

  const rows = await db
    .select({ moment: moments, userId: albums.userId })
    .from(moments)
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(and(...filters))
    .orderBy(desc(moments.createdAt), desc(moments.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const ids = page.map((row) => row.moment.id);

  const photoCounts = ids.length
    ? await db
        .select({ momentId: assets.momentId, value: count() })
        .from(assets)
        .where(and(inArray(assets.momentId, ids), isNull(assets.deletedAt)))
        .groupBy(assets.momentId)
    : [];
  const photoMap = new Map(photoCounts.map((row) => [row.momentId, row.value]));

  const items: AdminMomentView[] = page.map((row) => ({
    id: row.moment.id,
    albumId: row.moment.albumId,
    userId: row.userId,
    title: row.moment.title,
    eventDate: row.moment.eventDate,
    status: row.moment.status,
    photoCount: photoMap.get(row.moment.id) ?? 0,
    deletedAt: row.moment.deletedAt,
    createdAt: row.moment.createdAt,
  }));

  return {
    items,
    nextCursor: nextCursorFor(
      page.map((row) => ({ createdAt: row.moment.createdAt, id: row.moment.id })),
      hasMore,
    ),
  };
}

export async function listAdminAssets(
  env: Env,
  db: Database,
  options: PageOptions & { momentId: string },
): Promise<{ items: AdminAssetView[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 60);
  const cursor = decodeCursor<AdminContentCursor>(
    options.cursor,
    adminContentCursorSchema,
  );

  const filters = [
    eq(assets.momentId, options.momentId),
    options.includeDeleted ? undefined : isNull(assets.deletedAt),
    cursor
      ? or(
          lt(assets.createdAt, cursor.c),
          and(eq(assets.createdAt, cursor.c), lt(assets.id, cursor.i)),
        )
      : undefined,
  ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter));

  const rows = await db
    .select({ asset: assets, userId: albums.userId })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(and(...filters))
    .orderBy(desc(assets.createdAt), desc(assets.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);

  const items: AdminAssetView[] = await Promise.all(
    page.map(async (row) => ({
      id: row.asset.id,
      momentId: row.asset.momentId,
      userId: row.userId,
      filename: row.asset.filename,
      mimeType: row.asset.mimeType,
      size: row.asset.size,
      width: row.asset.width,
      height: row.asset.height,
      status: row.asset.status,
      deletedAt: row.asset.deletedAt,
      createdAt: row.asset.createdAt,
      thumbnailUrl:
        row.asset.status === "ready"
          ? await buildImageUrl(env, row.asset.thumbnailKey ?? row.asset.originalKey, ttl)
          : null,
    })),
  );

  return {
    items,
    nextCursor: nextCursorFor(
      page.map((row) => ({ createdAt: row.asset.createdAt, id: row.asset.id })),
      hasMore,
    ),
  };
}

/** Admin-scoped signing: no ownership filter, but still `ready` and alive. */
export async function createAdminAccessUrls(
  env: Env,
  db: Database,
  assetIds: string[],
  variant: "thumbnail" | "original",
): Promise<Record<string, string>> {
  const uniqueIds = [...new Set(assetIds)];
  const rows = await selectInChunks(uniqueIds, (ids) =>
    db
      .select({
        id: assets.id,
        originalKey: assets.originalKey,
        thumbnailKey: assets.thumbnailKey,
      })
      .from(assets)
      .where(and(inArray(assets.id, ids), eq(assets.status, "ready"))),
  );

  if (rows.length !== uniqueIds.length) throw notFound("有照片无法访问。");

  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);
  const result: Record<string, string> = {};
  for (const row of rows) {
    const key =
      variant === "thumbnail" ? (row.thumbnailKey ?? row.originalKey) : row.originalKey;
    result[row.id] = await buildImageUrl(env, key, ttl);
  }
  return result;
}

export async function deleteAdminAlbum(
  db: Database,
  actorUserId: string,
  albumId: string,
): Promise<void> {
  const album = await db.select().from(albums).where(eq(albums.id, albumId)).get();
  if (!album) throw notFound("相册不存在。");
  if (album.deletedAt) throw new ApiError(422, "INVALID_STATE", "相册已被删除。");

  const now = Date.now();
  // Admin removal bypasses the user trash on purpose (Admin Console PRD §10.1):
  // moderation takedowns are permanent, with the audit row as the record.
  const { statements, assetCount } = await buildAlbumPurgeStatements(db, album, now);
  await commitWithAudit(db, statements, {
    actorUserId,
    action: "album.delete",
    targetType: "album",
    targetId: albumId,
    detail: { ownerId: album.userId, assets: assetCount },
  });
}

export async function deleteAdminMoment(
  db: Database,
  actorUserId: string,
  momentId: string,
): Promise<void> {
  const row = await db
    .select({ moment: moments, album: albums })
    .from(moments)
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(eq(moments.id, momentId))
    .get();
  if (!row) throw notFound("瞬间不存在。");
  if (row.moment.deletedAt || row.album.deletedAt) {
    throw new ApiError(422, "INVALID_STATE", "瞬间已被删除。");
  }

  const { statements, assetCount } = await buildMomentPurgeStatements(
    db,
    row.moment,
    row.album,
    Date.now(),
  );
  await commitWithAudit(db, statements, {
    actorUserId,
    action: "moment.delete",
    targetType: "moment",
    targetId: momentId,
    detail: { ownerId: row.album.userId, albumId: row.album.id, assets: assetCount },
  });
}

export async function deleteAdminAsset(
  db: Database,
  actorUserId: string,
  assetId: string,
): Promise<void> {
  const row = await db
    .select({ asset: assets, moment: moments, album: albums })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(eq(assets.id, assetId))
    .get();
  if (!row) throw notFound("照片不存在。");
  if (row.asset.deletedAt || row.moment.deletedAt || row.album.deletedAt) {
    throw new ApiError(422, "INVALID_STATE", "照片已被删除。");
  }

  const statements = buildAssetPurgeStatements(
    db,
    row.asset,
    row.moment,
    row.album,
    Date.now(),
  );
  await commitWithAudit(db, statements, {
    actorUserId,
    action: "asset.delete",
    targetType: "asset",
    targetId: assetId,
    detail: { ownerId: row.album.userId, momentId: row.moment.id },
  });
}

type JobRow = typeof storageDeletionJobs.$inferSelect;

/**
 * Restore is only possible while the R2 object still exists (PRD §5.5).
 * `storage_deletion_jobs` is the authoritative record of that: a `done` job
 * means the bytes are gone and the row must not be resurrected.
 */
async function loadJobsForKeys(db: Database, keys: string[]): Promise<JobRow[]> {
  if (keys.length === 0) return [];
  return selectInChunks(keys, (chunkKeys) =>
    db
      .select()
      .from(storageDeletionJobs)
      .where(inArray(storageDeletionJobs.objectKey, chunkKeys)),
  );
}

function assertRestorable(jobs: JobRow[]): void {
  const cleaned = jobs.filter((job) => job.status === "done");
  if (cleaned.length > 0) {
    throw new ApiError(422, "INVALID_STATE", "部分文件已被物理清理，无法恢复。");
  }
}

function cancelJobStatements(db: Database, jobs: JobRow[]): unknown[] {
  return jobs
    .filter((job) => job.status !== "done")
    .map((job) =>
      db.delete(storageDeletionJobs).where(eq(storageDeletionJobs.id, job.id)),
    );
}

export async function restoreAdminAsset(
  db: Database,
  actorUserId: string,
  assetId: string,
): Promise<void> {
  const row = await db
    .select({ asset: assets, moment: moments, album: albums })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(eq(assets.id, assetId))
    .get();
  if (!row) throw notFound("照片不存在。");
  if (!row.asset.deletedAt) {
    throw new ApiError(422, "INVALID_STATE", "照片没有被删除。");
  }
  if (row.moment.deletedAt || row.album.deletedAt) {
    throw new ApiError(422, "INVALID_STATE", "请先恢复照片所属的瞬间或相册。");
  }

  const keys = [row.asset.originalKey, row.asset.thumbnailKey].filter(
    (key): key is string => Boolean(key),
  );
  const jobs = await loadJobsForKeys(db, keys);
  assertRestorable(jobs);

  const now = Date.now();
  const statements: unknown[] = [
    db
      .update(assets)
      .set({
        deletedAt: null,
        trashRootId: null,
        // Trashed rows keep their original status; only purged rows (`deleting`)
        // need a status to come back to.
        status: sql`case when ${assets.status} = 'deleting' then 'ready' else ${assets.status} end`,
        updatedAt: now,
      })
      .where(eq(assets.id, assetId)),
    ...cancelJobStatements(db, jobs),
  ];

  await commitWithAudit(db, statements, {
    actorUserId,
    action: "asset.restore",
    targetType: "asset",
    targetId: assetId,
    detail: { ownerId: row.album.userId, momentId: row.moment.id },
  });
}

export async function restoreAdminMoment(
  db: Database,
  actorUserId: string,
  momentId: string,
): Promise<void> {
  const row = await db
    .select({ moment: moments, album: albums })
    .from(moments)
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(eq(moments.id, momentId))
    .get();
  if (!row) throw notFound("瞬间不存在。");
  if (!row.moment.deletedAt) {
    throw new ApiError(422, "INVALID_STATE", "瞬间没有被删除。");
  }
  if (row.album.deletedAt) {
    throw new ApiError(422, "INVALID_STATE", "请先恢复瞬间所属的相册。");
  }

  // Trashed rows carry the root id; legacy purged rows only share the
  // deletion timestamp with the members of their own batch.
  const momentAssets = await db
    .select({
      id: assets.id,
      originalKey: assets.originalKey,
      thumbnailKey: assets.thumbnailKey,
    })
    .from(assets)
    .where(
      and(
        eq(assets.momentId, momentId),
        row.moment.trashRootId
          ? eq(assets.trashRootId, momentId)
          : eq(assets.deletedAt, row.moment.deletedAt),
      ),
    );

  const keys = momentAssets.flatMap((asset) =>
    [asset.originalKey, asset.thumbnailKey].filter((key): key is string => Boolean(key)),
  );
  const jobs = await loadJobsForKeys(db, keys);
  assertRestorable(jobs);

  const now = Date.now();
  const statements: unknown[] = [
    db
      .update(moments)
      .set({
        deletedAt: null,
        trashRootId: null,
        status: sql`case when ${moments.status} = 'deleting' then 'active' else ${moments.status} end`,
        updatedAt: now,
      })
      .where(eq(moments.id, momentId)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, row.album.id)),
  ];

  for (const ids of chunk(momentAssets.map((asset) => asset.id))) {
    statements.push(
      db
        .update(assets)
        .set({
          deletedAt: null,
          trashRootId: null,
          status: sql`case when ${assets.status} = 'deleting' then 'ready' else ${assets.status} end`,
          updatedAt: now,
        })
        .where(inArray(assets.id, ids)),
    );
  }
  statements.push(...cancelJobStatements(db, jobs));

  await commitWithAudit(db, statements, {
    actorUserId,
    action: "moment.restore",
    targetType: "moment",
    targetId: momentId,
    detail: { ownerId: row.album.userId, albumId: row.album.id },
  });
}

export async function restoreAdminAlbum(
  db: Database,
  actorUserId: string,
  albumId: string,
): Promise<void> {
  const album = await db.select().from(albums).where(eq(albums.id, albumId)).get();
  if (!album) throw notFound("相册不存在。");
  if (!album.deletedAt) {
    throw new ApiError(422, "INVALID_STATE", "相册没有被删除。");
  }

  const deletedAt = album.deletedAt;
  // Trashed rows carry the root id; legacy purged rows only share the
  // deletion timestamp with the members of their own batch.
  const memberFilter = album.trashRootId
    ? eq(moments.trashRootId, albumId)
    : eq(moments.deletedAt, deletedAt);
  const albumMoments = await db
    .select({ id: moments.id })
    .from(moments)
    .where(and(eq(moments.albumId, albumId), memberFilter));
  const momentIds = albumMoments.map((row) => row.id);

  const albumAssets = momentIds.length
    ? await selectInChunks(momentIds, (ids) =>
        db
          .select({
            id: assets.id,
            originalKey: assets.originalKey,
            thumbnailKey: assets.thumbnailKey,
          })
          .from(assets)
          .where(
            and(
              inArray(assets.momentId, ids),
              album.trashRootId
                ? eq(assets.trashRootId, albumId)
                : eq(assets.deletedAt, deletedAt),
            ),
          ),
      )
    : [];

  const keys = albumAssets.flatMap((asset) =>
    [asset.originalKey, asset.thumbnailKey].filter((key): key is string => Boolean(key)),
  );
  const jobs = await loadJobsForKeys(db, keys);
  assertRestorable(jobs);

  const now = Date.now();
  const statements: unknown[] = [
    db
      .update(albums)
      .set({ deletedAt: null, trashRootId: null, updatedAt: now })
      .where(eq(albums.id, albumId)),
  ];

  for (const ids of chunk(momentIds)) {
    statements.push(
      db
        .update(moments)
        .set({
          deletedAt: null,
          trashRootId: null,
          status: sql`case when ${moments.status} = 'deleting' then 'active' else ${moments.status} end`,
          updatedAt: now,
        })
        .where(inArray(moments.id, ids)),
    );
  }
  for (const ids of chunk(albumAssets.map((asset) => asset.id))) {
    statements.push(
      db
        .update(assets)
        .set({
          deletedAt: null,
          trashRootId: null,
          status: sql`case when ${assets.status} = 'deleting' then 'ready' else ${assets.status} end`,
          updatedAt: now,
        })
        .where(inArray(assets.id, ids)),
    );
  }
  statements.push(...cancelJobStatements(db, jobs));

  await commitWithAudit(db, statements, {
    actorUserId,
    action: "album.restore",
    targetType: "album",
    targetId: albumId,
    detail: {
      ownerId: album.userId,
      moments: momentIds.length,
      assets: albumAssets.length,
    },
  });
}
