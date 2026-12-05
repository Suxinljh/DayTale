import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments } from "@db/schema";
import type { AlbumRow, MomentRow } from "@db/schema";
import type { MomentDetail, MomentSummary } from "@shared/types";
import { chunk, selectInChunks } from "@worker/lib/db-chunks";
import { runBatch } from "@worker/lib/db-batch";
import { ApiError } from "@worker/lib/errors";
import {
  decodeCursor,
  encodeCursor,
  momentsCursorSchema,
  parseLimit,
} from "@worker/lib/pagination";
import { numberFromEnv } from "@worker/lib/validate";
import {
  assertMomentCoverValid,
  getOwnedAlbum,
  getOwnedMoment,
} from "@worker/services/permission.service";
import { assertCanCreateMoment } from "@worker/services/quota.service";
import { enqueueAssetDeletionJobs } from "@worker/storage/deletion-jobs";
import { buildImageUrl } from "@worker/storage/image-url";
import type { Env } from "@worker/types";

type GalleryAsset = {
  id: string;
  momentId: string;
  thumbnailKey: string | null;
  originalKey: string;
  width: number | null;
  height: number | null;
};

/** Photos in a stacked cover — the first three of the moment. */
const COVER_STACK_SIZE = 3;

async function signKey(env: Env, key: string | null): Promise<string | null> {
  if (!key) return null;
  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);
  return buildImageUrl(env, key, ttl);
}

async function signKeys(env: Env, keys: string[]): Promise<string[]> {
  const urls = await Promise.all(keys.map((key) => signKey(env, key)));
  return urls.filter((url): url is string => Boolean(url));
}

async function loadAssetsByMoment(
  db: Database,
  momentIds: string[],
): Promise<Map<string, GalleryAsset[]>> {
  const grouped = new Map<string, GalleryAsset[]>();
  if (momentIds.length === 0) return grouped;

  const rows = await selectInChunks(momentIds, (chunkIds) =>
    db
      .select({
        id: assets.id,
        momentId: assets.momentId,
        thumbnailKey: assets.thumbnailKey,
        originalKey: assets.originalKey,
        width: assets.width,
        height: assets.height,
      })
      .from(assets)
      .where(
        and(
          inArray(assets.momentId, chunkIds),
          eq(assets.status, "ready"),
          isNull(assets.deletedAt),
        ),
      )
      .orderBy(assets.sortOrder, assets.createdAt),
  );

  for (const row of rows) {
    const list = grouped.get(row.momentId) ?? [];
    list.push(row);
    grouped.set(row.momentId, list);
  }

  return grouped;
}

export interface TimelinePage {
  items: MomentSummary[];
  nextCursor: string | null;
}

export async function listTimeline(
  env: Env,
  db: Database,
  userId: string,
  albumId: string,
  options: { limit?: string | null; cursor?: string | null } = {},
): Promise<TimelinePage> {
  await getOwnedAlbum(db, userId, albumId);

  const limit = parseLimit(options.limit);
  const cursor = decodeCursor(options.cursor, momentsCursorSchema);

  // Chronological keyset: date first, then the manual order, creation time and
  // finally the id so two moments created in the same millisecond never repeat
  // or vanish at a page boundary.
  const pageFilter = cursor
    ? sql`(${moments.eventDate}, ${moments.sortOrder}, ${moments.createdAt}, ${moments.id}) > (${cursor.d}, ${cursor.s}, ${cursor.c}, ${cursor.i})`
    : undefined;

  const rows = await db
    .select()
    .from(moments)
    .where(
      and(
        eq(moments.albumId, albumId),
        eq(moments.status, "active"),
        isNull(moments.deletedAt),
        pageFilter,
      ),
    )
    .orderBy(moments.eventDate, moments.sortOrder, moments.createdAt, moments.id)
    .limit(limit + 1);

  const pageRows = rows.slice(0, limit);
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    rows.length > limit && lastRow
      ? encodeCursor({
          d: lastRow.eventDate,
          s: lastRow.sortOrder,
          c: lastRow.createdAt,
          i: lastRow.id,
        })
      : null;

  if (pageRows.length === 0) return { items: [], nextCursor: null };

  const assetsByMoment = await loadAssetsByMoment(
    db,
    pageRows.map((row) => row.id),
  );
  const covers = new Map<string, GalleryAsset>();
  for (const list of assetsByMoment.values()) {
    for (const asset of list) covers.set(asset.id, asset);
  }

  const items = await Promise.all(
    pageRows.map(async (row) => {
      const list = assetsByMoment.get(row.id) ?? [];
      const explicitCover = row.coverAssetId ? covers.get(row.coverAssetId) : undefined;
      const cover = explicitCover ?? list[0];
      const key = cover ? (cover.thumbnailKey ?? cover.originalKey) : null;
      const coverImages = await signKeys(
        env,
        list
          .slice(0, COVER_STACK_SIZE)
          .map((asset) => asset.thumbnailKey ?? asset.originalKey),
      );

      return {
        id: row.id,
        albumId: row.albumId,
        title: row.title,
        description: row.description,
        eventDate: row.eventDate,
        coverAssetId: row.coverAssetId,
        coverUrl: await signKey(env, key),
        coverImages,
        coverWidth: cover?.width ?? null,
        coverHeight: cover?.height ?? null,
        photoCount: list.length,
        status: row.status,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      } satisfies MomentSummary;
    }),
  );

  return { items, nextCursor };
}

export async function getMoment(
  env: Env,
  db: Database,
  userId: string,
  momentId: string,
): Promise<MomentDetail> {
  const { moment, album } = await getOwnedMoment(db, userId, momentId);
  const assetsByMoment = await loadAssetsByMoment(db, [momentId]);
  const list = assetsByMoment.get(momentId) ?? [];
  const explicitCover = moment.coverAssetId
    ? list.find((asset) => asset.id === moment.coverAssetId)
    : undefined;
  const cover = explicitCover ?? list[0];
  const coverImages = await signKeys(
    env,
    list
      .slice(0, COVER_STACK_SIZE)
      .map((asset) => asset.thumbnailKey ?? asset.originalKey),
  );

  return {
    id: moment.id,
    albumId: moment.albumId,
    albumTitle: album.title,
    title: moment.title,
    description: moment.description,
    eventDate: moment.eventDate,
    coverAssetId: moment.coverAssetId,
    coverUrl: await signKey(
      env,
      cover ? (cover.thumbnailKey ?? cover.originalKey) : null,
    ),
    coverImages,
    coverWidth: cover?.width ?? null,
    coverHeight: cover?.height ?? null,
    photoCount: list.length,
    status: moment.status,
    createdAt: moment.createdAt,
    updatedAt: moment.updatedAt,
  };
}

export async function createDraftMoment(
  env: Env,
  db: Database,
  userId: string,
  albumId: string,
  input: { title: string; eventDate: string; description?: string },
): Promise<string> {
  await getOwnedAlbum(db, userId, albumId);
  await assertCanCreateMoment(env, db, albumId);

  const now = Date.now();
  const momentId = crypto.randomUUID();

  await runBatch(db, [
    db.insert(moments).values({
      id: momentId,
      albumId,
      title: input.title,
      description: input.description ?? null,
      eventDate: input.eventDate,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    }),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, albumId)),
  ]);

  return momentId;
}

export async function publishMoment(
  db: Database,
  userId: string,
  momentId: string,
): Promise<void> {
  const { moment } = await getOwnedMoment(db, userId, momentId);

  const [result] = await db
    .select({ count: sql<number>`count(*)` })
    .from(assets)
    .where(
      and(
        eq(assets.momentId, momentId),
        eq(assets.status, "ready"),
        isNull(assets.deletedAt),
      ),
    );

  if (Number(result?.count ?? 0) === 0) {
    throw new ApiError(409, "CONFLICT", "至少放一张照片，才能发布这个瞬间。");
  }

  const now = Date.now();
  await runBatch(db, [
    db
      .update(moments)
      .set({ status: "active", updatedAt: now })
      .where(eq(moments.id, momentId)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, moment.albumId)),
  ]);
}

export async function updateMoment(
  db: Database,
  userId: string,
  momentId: string,
  patch: {
    title?: string;
    eventDate?: string;
    description?: string | null;
    coverAssetId?: string | null;
  },
): Promise<void> {
  const { moment } = await getOwnedMoment(db, userId, momentId);

  if (patch.coverAssetId) {
    await assertMomentCoverValid(db, momentId, patch.coverAssetId);
  }

  const now = Date.now();
  await runBatch(db, [
    db
      .update(moments)
      .set({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.eventDate !== undefined ? { eventDate: patch.eventDate } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.coverAssetId !== undefined ? { coverAssetId: patch.coverAssetId } : {}),
        updatedAt: now,
      })
      .where(eq(moments.id, momentId)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, moment.albumId)),
  ]);
}

/**
 * Statements that move a moment and its still-alive photos into the trash.
 * Status is preserved (a draft stays a draft); photos deleted earlier keep
 * their own trash root. No R2 jobs are enqueued until the trash is purged.
 */
export async function buildMomentTrashStatements(
  db: Database,
  moment: MomentRow,
  album: AlbumRow,
  now: number,
): Promise<{ statements: unknown[]; assetCount: number }> {
  const momentId = moment.id;

  const momentAssets = await db
    .select({ id: assets.id })
    .from(assets)
    .where(and(eq(assets.momentId, momentId), isNull(assets.deletedAt)));

  const statements: unknown[] = [
    db
      .update(moments)
      .set({ deletedAt: now, trashRootId: momentId, updatedAt: now })
      .where(eq(moments.id, momentId)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, moment.albumId)),
  ];

  // Deleting a moment must not leave the album cover pointing at a photo that
  // is about to disappear (same cleanup `deleteAsset` performs).
  if (
    album.coverAssetId &&
    momentAssets.some((asset) => asset.id === album.coverAssetId)
  ) {
    statements.push(
      db
        .update(albums)
        .set({ coverAssetId: null, updatedAt: now })
        .where(eq(albums.id, album.id)),
    );
  }

  // 90 ids + 3 SET values stays under D1's 100 bound parameters.
  for (const ids of chunk(momentAssets.map((asset) => asset.id))) {
    statements.push(
      db
        .update(assets)
        .set({ deletedAt: now, trashRootId: momentId, updatedAt: now })
        .where(inArray(assets.id, ids)),
    );
  }

  return { statements, assetCount: momentAssets.length };
}

/**
 * Permanent deletion of a moment and every photo it ever held, regardless of
 * prior state. Used by the admin console, manual trash purge and the expiry
 * cron; R2 objects become cron deletion jobs.
 */
export async function buildMomentPurgeStatements(
  db: Database,
  moment: MomentRow,
  album: AlbumRow,
  now: number,
): Promise<{ statements: unknown[]; assetCount: number }> {
  const momentId = moment.id;

  const momentAssets = await db
    .select({
      id: assets.id,
      originalKey: assets.originalKey,
      thumbnailKey: assets.thumbnailKey,
    })
    .from(assets)
    .where(eq(assets.momentId, momentId));

  const statements: unknown[] = [
    db
      .update(moments)
      .set({
        deletedAt: sql`coalesce(${moments.deletedAt}, ${now})`,
        trashRootId: null,
        status: "deleting",
        updatedAt: now,
      })
      .where(eq(moments.id, momentId)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, moment.albumId)),
  ];

  if (
    album.coverAssetId &&
    momentAssets.some((asset) => asset.id === album.coverAssetId)
  ) {
    statements.push(
      db
        .update(albums)
        .set({ coverAssetId: null, updatedAt: now })
        .where(eq(albums.id, album.id)),
    );
  }

  // 90 ids + 4 SET values stays under D1's 100 bound parameters.
  for (const ids of chunk(momentAssets.map((asset) => asset.id))) {
    statements.push(
      db
        .update(assets)
        .set({
          deletedAt: sql`coalesce(${assets.deletedAt}, ${now})`,
          trashRootId: null,
          status: "deleting",
          updatedAt: now,
        })
        .where(inArray(assets.id, ids)),
    );
  }

  for (const asset of momentAssets) {
    statements.push(...enqueueAssetDeletionJobs(db, asset, now));
  }

  return { statements, assetCount: momentAssets.length };
}

export async function deleteMoment(
  db: Database,
  userId: string,
  momentId: string,
): Promise<void> {
  const { moment, album } = await getOwnedMoment(db, userId, momentId);
  const { statements } = await buildMomentTrashStatements(db, moment, album, Date.now());

  await runBatch(db, statements);
}
