import { and, desc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments } from "@db/schema";
import type { EmptyTrashResult, TrashItem } from "@shared/types";
import {
  DEFAULT_TRASH_RETENTION_DAYS,
  trashExpiresAt,
  type TrashRootType,
} from "@shared/schemas/trash";
import { chunk, selectInChunks } from "@worker/lib/db-chunks";
import { runBatch } from "@worker/lib/db-batch";
import { ApiError } from "@worker/lib/errors";
import {
  decodeCursor,
  encodeCursor,
  parseLimit,
  trashCursorSchema,
} from "@worker/lib/pagination";
import { numberFromEnv } from "@worker/lib/validate";
import {
  getOwnedAlbum,
  getOwnedAsset,
  getOwnedMoment,
  getOwnedTrashedAlbum,
  getOwnedTrashedAsset,
  getOwnedTrashedMoment,
} from "@worker/services/permission.service";
import {
  assertCanCreateAlbum,
  assertCanCreateMoment,
  assertWithinQuota,
} from "@worker/services/quota.service";
import { buildAlbumPurgeStatements } from "@worker/services/album.service";
import { buildMomentPurgeStatements } from "@worker/services/moment.service";
import { buildAssetPurgeStatements } from "@worker/services/photo.service";
import { buildImageUrl } from "@worker/storage/image-url";
import type { Env } from "@worker/types";

/**
 * Trash: user deletions land here for a retention window before the cron
 * purges them for good. A "root" is what the user actually deleted (an album,
 * a moment or a single photo); cascade-deleted children carry the root's id
 * and are restored or purged with it, never listed on their own.
 *
 * Trash does not count against the quota — deleting frees space immediately,
 * and restoring re-validates it, which is exactly when "storage full" must
 * surface as a restore failure.
 */

export function trashRetentionDays(env: Env): number {
  return numberFromEnv(env.TRASH_RETENTION_DAYS, DEFAULT_TRASH_RETENTION_DAYS);
}

export interface TrashPage {
  items: TrashItem[];
  nextCursor: string | null;
}

interface RootRow {
  type: TrashRootType;
  id: string;
  title: string;
  deletedAt: number;
}

/** First ready photo per root, picked in SQL so a huge album costs one query. */
async function firstTrashThumbnails(
  db: Database,
  rootIds: string[],
): Promise<Map<string, { thumbnailKey: string | null; originalKey: string }>> {
  const rows = await selectInChunks(rootIds, (ids) => {
    const ranked = db
      .select({
        rootId: assets.trashRootId,
        thumbnailKey: assets.thumbnailKey,
        originalKey: assets.originalKey,
        rn: sql<number>`row_number() over (partition by ${assets.trashRootId} order by ${assets.createdAt}, ${assets.id})`.as(
          "rn",
        ),
      })
      .from(assets)
      .where(and(inArray(assets.trashRootId, ids), eq(assets.status, "ready")))
      .as("ranked_trash_assets");

    return db
      .select({
        rootId: ranked.rootId,
        thumbnailKey: ranked.thumbnailKey,
        originalKey: ranked.originalKey,
      })
      .from(ranked)
      .where(eq(ranked.rn, 1));
  });

  const map = new Map<string, { thumbnailKey: string | null; originalKey: string }>();
  for (const row of rows) {
    if (row.rootId) {
      map.set(row.rootId, {
        thumbnailKey: row.thumbnailKey,
        originalKey: row.originalKey,
      });
    }
  }
  return map;
}

export async function listTrash(
  env: Env,
  db: Database,
  userId: string,
  options: { limit?: string | null; cursor?: string | null } = {},
): Promise<TrashPage> {
  const limit = parseLimit(options.limit);
  const cursor = decodeCursor(options.cursor, trashCursorSchema);
  const retentionDays = trashRetentionDays(env);

  // One keyset over three tables: each query applies the same cursor and
  // sort, the merge happens here. `id` completes the key for timestamp ties.
  const pageFilter = (deletedAt: unknown, id: unknown) =>
    cursor ? sql`(${deletedAt}, ${id}) < (${cursor.d}, ${cursor.i})` : undefined;

  const [albumRows, momentRows, assetRows] = await Promise.all([
    db
      .select({ id: albums.id, title: albums.title, deletedAt: albums.deletedAt })
      .from(albums)
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(albums.deletedAt),
          eq(albums.trashRootId, albums.id),
          pageFilter(albums.deletedAt, albums.id),
        ),
      )
      .orderBy(desc(albums.deletedAt), desc(albums.id))
      .limit(limit + 1),
    db
      .select({ id: moments.id, title: moments.title, deletedAt: moments.deletedAt })
      .from(moments)
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(moments.deletedAt),
          eq(moments.trashRootId, moments.id),
          pageFilter(moments.deletedAt, moments.id),
        ),
      )
      .orderBy(desc(moments.deletedAt), desc(moments.id))
      .limit(limit + 1),
    db
      .select({ id: assets.id, title: assets.filename, deletedAt: assets.deletedAt })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(assets.deletedAt),
          eq(assets.trashRootId, assets.id),
          pageFilter(assets.deletedAt, assets.id),
        ),
      )
      .orderBy(desc(assets.deletedAt), desc(assets.id))
      .limit(limit + 1),
  ]);

  const merged: RootRow[] = [
    ...albumRows.map((row) => ({
      type: "album" as const,
      id: row.id,
      title: row.title,
      deletedAt: row.deletedAt ?? 0,
    })),
    ...momentRows.map((row) => ({
      type: "moment" as const,
      id: row.id,
      title: row.title,
      deletedAt: row.deletedAt ?? 0,
    })),
    ...assetRows.map((row) => ({
      type: "asset" as const,
      id: row.id,
      title: row.title,
      deletedAt: row.deletedAt ?? 0,
    })),
  ].sort((a, b) => b.deletedAt - a.deletedAt || (b.id > a.id ? 1 : b.id < a.id ? -1 : 0));

  const pageRows = merged.slice(0, limit);
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    merged.length > limit && lastRow
      ? encodeCursor({ d: lastRow.deletedAt, i: lastRow.id })
      : null;

  const albumRootIds = pageRows.filter((r) => r.type === "album").map((r) => r.id);
  const containerRootIds = pageRows.filter((r) => r.type !== "asset").map((r) => r.id);
  const assetRootIds = pageRows.filter((r) => r.type === "asset").map((r) => r.id);

  const [assetStats, momentStats, assetRootRows, thumbnails] = await Promise.all([
    containerRootIds.length
      ? selectInChunks(containerRootIds, (ids) =>
          db
            .select({
              rootId: assets.trashRootId,
              photos: sql<number>`count(*)`,
              bytes: sql<number>`coalesce(sum(${assets.size}), 0)`,
            })
            .from(assets)
            .where(inArray(assets.trashRootId, ids))
            .groupBy(assets.trashRootId),
        )
      : Promise.resolve([]),
    albumRootIds.length
      ? selectInChunks(albumRootIds, (ids) =>
          db
            .select({
              rootId: moments.trashRootId,
              moments: sql<number>`count(*)`,
            })
            .from(moments)
            .where(inArray(moments.trashRootId, ids))
            .groupBy(moments.trashRootId),
        )
      : Promise.resolve([]),
    assetRootIds.length
      ? selectInChunks(assetRootIds, (ids) =>
          db
            .select({
              id: assets.id,
              size: assets.size,
              status: assets.status,
              thumbnailKey: assets.thumbnailKey,
              originalKey: assets.originalKey,
            })
            .from(assets)
            .where(inArray(assets.id, ids)),
        )
      : Promise.resolve([]),
    containerRootIds.length
      ? firstTrashThumbnails(db, containerRootIds)
      : Promise.resolve(
          new Map<string, { thumbnailKey: string | null; originalKey: string }>(),
        ),
  ]);

  const assetStatsMap = new Map(
    assetStats.map((row) => [
      row.rootId,
      { photos: Number(row.photos), bytes: Number(row.bytes) },
    ]),
  );
  const momentStatsMap = new Map(
    momentStats.map((row) => [row.rootId, Number(row.moments)]),
  );
  const assetRootMap = new Map(assetRootRows.map((row) => [row.id, row]));

  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);
  const sign = (key: string | null) => (key ? buildImageUrl(env, key, ttl) : null);

  const items: TrashItem[] = await Promise.all(
    pageRows.map(async (row) => {
      const base = {
        type: row.type,
        id: row.id,
        title: row.title,
        deletedAt: row.deletedAt,
        expiresAt: trashExpiresAt(row.deletedAt, retentionDays),
      };

      if (row.type === "asset") {
        const asset = assetRootMap.get(row.id);
        const key =
          asset && asset.status === "ready"
            ? (asset.thumbnailKey ?? asset.originalKey)
            : null;
        return {
          ...base,
          thumbnailUrl: await sign(key),
          momentCount: 0,
          photoCount: 1,
          bytes: asset?.size ?? 0,
        };
      }

      const stats = assetStatsMap.get(row.id);
      const thumb = thumbnails.get(row.id);
      return {
        ...base,
        thumbnailUrl: await sign(
          thumb ? (thumb.thumbnailKey ?? thumb.originalKey) : null,
        ),
        momentCount: row.type === "album" ? (momentStatsMap.get(row.id) ?? 0) : 0,
        photoCount: stats?.photos ?? 0,
        bytes: stats?.bytes ?? 0,
      };
    }),
  );

  return { items, nextCursor };
}

/** Restoring re-validates the quota; the message must say "restore failed". */
async function assertRestoreWithinQuota(
  env: Env,
  db: Database,
  userId: string,
  delta: { photos: number; bytes: number },
): Promise<void> {
  try {
    await assertWithinQuota(env, db, userId, delta);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 413 || error.status === 409)) {
      throw new ApiError(
        error.status,
        error.code,
        `恢复失败：${error.message}请先清理空间后再试。`,
      );
    }
    throw error;
  }
}

async function rootAssetTotals(
  db: Database,
  rootId: string,
): Promise<{ photos: number; bytes: number }> {
  const [row] = await db
    .select({
      photos: sql<number>`count(*)`,
      bytes: sql<number>`coalesce(sum(${assets.size}), 0)`,
    })
    .from(assets)
    .where(eq(assets.trashRootId, rootId));
  return { photos: Number(row?.photos ?? 0), bytes: Number(row?.bytes ?? 0) };
}

/**
 * A child root can only come back while its containers are alive. A container
 * still in the trash is a "restore it first" 409; a purged one is final.
 */
function assertParentRestorable(
  deletedAt: number | null,
  trashRootId: string | null,
  label: string,
): void {
  if (!deletedAt) return;
  throw new ApiError(
    409,
    "CONFLICT",
    trashRootId
      ? `所在${label}还在回收站，请先恢复它。`
      : `所在${label}已被永久删除，无法恢复。`,
  );
}

export async function restoreTrashRoot(
  env: Env,
  db: Database,
  userId: string,
  type: TrashRootType,
  id: string,
): Promise<void> {
  const now = Date.now();

  if (type === "album") {
    const album = await getOwnedTrashedAlbum(db, userId, id);
    try {
      await assertCanCreateAlbum(env, db, userId);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        throw new ApiError(
          409,
          "CONFLICT",
          "恢复失败：相册数量已达上限，请先删除部分相册。",
        );
      }
      throw error;
    }
    await assertRestoreWithinQuota(env, db, userId, await rootAssetTotals(db, id));

    const [rootMoments, rootAssets] = await Promise.all([
      db.select({ id: moments.id }).from(moments).where(eq(moments.trashRootId, id)),
      db.select({ id: assets.id }).from(assets).where(eq(assets.trashRootId, id)),
    ]);

    // Children first, root last: a partial batch leaves children alive under
    // a trashed root, which `reconcileDeletedContainers` puts back in the trash.
    const statements: unknown[] = [];
    for (const ids of chunk(rootMoments.map((row) => row.id))) {
      statements.push(
        db
          .update(moments)
          .set({ deletedAt: null, trashRootId: null, updatedAt: now })
          .where(and(inArray(moments.id, ids), eq(moments.trashRootId, id))),
      );
    }
    for (const ids of chunk(rootAssets.map((row) => row.id))) {
      statements.push(
        db
          .update(assets)
          .set({ deletedAt: null, trashRootId: null, updatedAt: now })
          .where(and(inArray(assets.id, ids), eq(assets.trashRootId, id))),
      );
    }
    statements.push(
      db
        .update(albums)
        .set({ deletedAt: null, trashRootId: null, updatedAt: now })
        .where(
          and(eq(albums.id, id), eq(albums.userId, userId), eq(albums.trashRootId, id)),
        ),
    );

    await runBatch(db, statements);
    // Conditional updates no-op if a concurrent purge won the race; the
    // ownership read turns that into a honest 404 instead of a fake success.
    await getOwnedAlbum(db, userId, album.id);
    return;
  }

  if (type === "moment") {
    const { moment, album } = await getOwnedTrashedMoment(db, userId, id);
    assertParentRestorable(album.deletedAt, album.trashRootId, "相册");
    try {
      await assertCanCreateMoment(env, db, moment.albumId);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        throw new ApiError(409, "CONFLICT", "恢复失败：该相册的瞬间数量已达上限。");
      }
      throw error;
    }
    await assertRestoreWithinQuota(env, db, userId, await rootAssetTotals(db, id));

    const rootAssets = await db
      .select({ id: assets.id })
      .from(assets)
      .where(eq(assets.trashRootId, id));

    const statements: unknown[] = [];
    for (const ids of chunk(rootAssets.map((row) => row.id))) {
      statements.push(
        db
          .update(assets)
          .set({ deletedAt: null, trashRootId: null, updatedAt: now })
          .where(and(inArray(assets.id, ids), eq(assets.trashRootId, id))),
      );
    }
    statements.push(
      db
        .update(moments)
        .set({ deletedAt: null, trashRootId: null, updatedAt: now })
        .where(and(eq(moments.id, id), eq(moments.trashRootId, id))),
      db.update(albums).set({ updatedAt: now }).where(eq(albums.id, moment.albumId)),
    );

    await runBatch(db, statements);
    await getOwnedMoment(db, userId, id);
    return;
  }

  const { asset, moment, album } = await getOwnedTrashedAsset(db, userId, id);
  assertParentRestorable(moment.deletedAt, moment.trashRootId, "瞬间");
  assertParentRestorable(album.deletedAt, album.trashRootId, "相册");
  await assertRestoreWithinQuota(env, db, userId, { photos: 1, bytes: asset.size });

  await runBatch(db, [
    db
      .update(assets)
      .set({ deletedAt: null, trashRootId: null, updatedAt: now })
      .where(and(eq(assets.id, id), eq(assets.trashRootId, id))),
    db.update(moments).set({ updatedAt: now }).where(eq(moments.id, moment.id)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, album.id)),
  ]);
  await getOwnedAsset(db, userId, id);
}

/** Permanent deletion of one root, bypassing the retention window. */
export async function purgeTrashRoot(
  db: Database,
  userId: string,
  type: TrashRootType,
  id: string,
): Promise<void> {
  const now = Date.now();

  if (type === "album") {
    const album = await getOwnedTrashedAlbum(db, userId, id);
    const { statements } = await buildAlbumPurgeStatements(db, album, now);
    await runBatch(db, statements);
    return;
  }
  if (type === "moment") {
    const { moment, album } = await getOwnedTrashedMoment(db, userId, id);
    const { statements } = await buildMomentPurgeStatements(db, moment, album, now);
    await runBatch(db, statements);
    return;
  }
  const { asset, moment, album } = await getOwnedTrashedAsset(db, userId, id);
  await runBatch(db, buildAssetPurgeStatements(db, asset, moment, album, now));
}

async function listRootKeys(
  db: Database,
  userId: string,
  limit: number,
): Promise<{ type: TrashRootType; id: string }[]> {
  // Albums first: purging one also physically removes any child roots inside
  // it, so the remaining passes have less work to do.
  const [albumRows, momentRows, assetRows] = await Promise.all([
    db
      .select({ id: albums.id })
      .from(albums)
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(albums.deletedAt),
          eq(albums.trashRootId, albums.id),
        ),
      )
      .limit(limit),
    db
      .select({ id: moments.id })
      .from(moments)
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(moments.deletedAt),
          eq(moments.trashRootId, moments.id),
        ),
      )
      .limit(limit),
    db
      .select({ id: assets.id })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(assets.deletedAt),
          eq(assets.trashRootId, assets.id),
        ),
      )
      .limit(limit),
  ]);

  return [
    ...albumRows.map((row) => ({ type: "album" as const, id: row.id })),
    ...momentRows.map((row) => ({ type: "moment" as const, id: row.id })),
    ...assetRows.map((row) => ({ type: "asset" as const, id: row.id })),
  ].slice(0, limit);
}

async function countTrashRoots(db: Database, userId: string): Promise<number> {
  const [albumRow, momentRow, assetRow] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(albums)
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(albums.deletedAt),
          eq(albums.trashRootId, albums.id),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)` })
      .from(moments)
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(moments.deletedAt),
          eq(moments.trashRootId, moments.id),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)` })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(assets.deletedAt),
          eq(assets.trashRootId, assets.id),
        ),
      ),
  ]);
  return (
    Number(albumRow[0]?.count ?? 0) +
    Number(momentRow[0]?.count ?? 0) +
    Number(assetRow[0]?.count ?? 0)
  );
}

/**
 * Bounded per request so a huge trash cannot exhaust D1 subrequests; the
 * client keeps calling while `remaining > 0`.
 */
export async function emptyTrash(
  db: Database,
  userId: string,
  cap = 20,
): Promise<EmptyTrashResult> {
  const roots = await listRootKeys(db, userId, cap);
  let purged = 0;
  for (const root of roots) {
    try {
      await purgeTrashRoot(db, userId, root.type, root.id);
      purged += 1;
    } catch (error) {
      // A concurrent purge/expiry already took this root — not an error.
      if (error instanceof ApiError && error.status === 404) continue;
      throw error;
    }
  }
  const remaining = await countTrashRoots(db, userId);
  return { purged, remaining };
}

/**
 * Cron stage: purge roots whose retention window has elapsed. Bounded per
 * tick; whatever does not fit is picked up by the next one. Album roots go
 * first because their purge also clears the child roots inside them.
 */
export async function purgeExpiredTrash(
  env: Env,
  db: Database,
  limit = 10,
): Promise<number> {
  const cutoff = Date.now() - trashRetentionDays(env) * 24 * 60 * 60 * 1000;
  let processed = 0;

  const expiredAlbums = await db
    .select()
    .from(albums)
    .where(
      and(
        isNotNull(albums.deletedAt),
        eq(albums.trashRootId, albums.id),
        lte(albums.deletedAt, cutoff),
      ),
    )
    .limit(limit);
  for (const album of expiredAlbums) {
    const { statements } = await buildAlbumPurgeStatements(db, album, Date.now());
    await runBatch(db, statements);
    processed += 1;
  }
  if (processed >= limit) return processed;

  const expiredMoments = await db
    .select({ moment: moments, album: albums })
    .from(moments)
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        isNotNull(moments.deletedAt),
        eq(moments.trashRootId, moments.id),
        lte(moments.deletedAt, cutoff),
      ),
    )
    .limit(limit - processed);
  for (const row of expiredMoments) {
    const { statements } = await buildMomentPurgeStatements(
      db,
      row.moment,
      row.album,
      Date.now(),
    );
    await runBatch(db, statements);
    processed += 1;
  }
  if (processed >= limit) return processed;

  const expiredAssets = await db
    .select({ asset: assets, moment: moments, album: albums })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        isNotNull(assets.deletedAt),
        eq(assets.trashRootId, assets.id),
        lte(assets.deletedAt, cutoff),
      ),
    )
    .limit(limit - processed);
  for (const row of expiredAssets) {
    await runBatch(
      db,
      buildAssetPurgeStatements(db, row.asset, row.moment, row.album, Date.now()),
    );
    processed += 1;
  }

  if (processed > 0) {
    console.log(JSON.stringify({ event: "trash.expired_purged", count: processed }));
  }
  return processed;
}
