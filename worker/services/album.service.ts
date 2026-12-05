import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments, userPreferences } from "@db/schema";
import type { AlbumRow } from "@db/schema";
import type { AlbumSummary } from "@shared/types";
import { chunk, selectInChunks } from "@worker/lib/db-chunks";
import { runBatch } from "@worker/lib/db-batch";
import {
  albumsCursorSchema,
  decodeCursor,
  encodeCursor,
  parseLimit,
} from "@worker/lib/pagination";

import { numberFromEnv } from "@worker/lib/validate";
import {
  assertAlbumCoverValid,
  getOwnedAlbum,
} from "@worker/services/permission.service";
import { assertCanCreateAlbum } from "@worker/services/quota.service";
import { enqueueAssetDeletionJobs } from "@worker/storage/deletion-jobs";
import { buildImageUrl } from "@worker/storage/image-url";
import type { Env } from "@worker/types";

type CoverAsset = { id: string; thumbnailKey: string | null; originalKey: string };

async function signedCoverUrl(
  env: Env,
  asset: CoverAsset | undefined,
): Promise<string | null> {
  if (!asset) return null;
  const key = asset.thumbnailKey ?? asset.originalKey;
  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);
  return buildImageUrl(env, key, ttl);
}

async function loadCoverMap(
  env: Env,
  db: Database,
  userId: string,
  coverAssetIds: (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(coverAssetIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return new Map();

  // `albums.cover_asset_id` is validated on write, but the query still walks the
  // full asset → moment → album chain so a stray id from dirty data can never
  // be signed for the wrong account.
  const rows = await selectInChunks(ids, (chunkIds) =>
    db
      .select({
        id: assets.id,
        thumbnailKey: assets.thumbnailKey,
        originalKey: assets.originalKey,
      })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          inArray(assets.id, chunkIds),
          eq(albums.userId, userId),
          eq(assets.status, "ready"),
          isNull(assets.deletedAt),
          isNull(moments.deletedAt),
          isNull(albums.deletedAt),
        ),
      ),
  );

  const map = new Map<string, string>();
  for (const row of rows) {
    const url = await signedCoverUrl(env, row);
    if (url) map.set(row.id, url);
  }

  return map;
}

/**
 * Up to three signed photos per album for the stacked cover: the first photo of
 * the album's earliest moments, walking forward until three are found.
 */
const COVER_STACK_SIZE = 3;

async function loadAlbumCoverStacks(
  env: Env,
  db: Database,
  albumIds: string[],
): Promise<Map<string, string[]>> {
  const stacks = new Map<string, string[]>();
  if (albumIds.length === 0) return stacks;

  const momentRows = await selectInChunks(albumIds, (chunkIds) =>
    db
      .select({ id: moments.id, albumId: moments.albumId })
      .from(moments)
      .where(
        and(
          inArray(moments.albumId, chunkIds),
          eq(moments.status, "active"),
          isNull(moments.deletedAt),
        ),
      )
      .orderBy(moments.albumId, moments.eventDate, moments.sortOrder, moments.createdAt),
  );

  const momentsByAlbum = new Map<string, string[]>();
  for (const row of momentRows) {
    const list = momentsByAlbum.get(row.albumId) ?? [];
    list.push(row.id);
    momentsByAlbum.set(row.albumId, list);
  }

  // A cover stack is three photos, so only the first three moments of each album
  // can contribute one. Querying every moment of every album would read the
  // user's whole library just to build a thumbnail strip.
  const contributingMomentIds: string[] = [];
  for (const ids of momentsByAlbum.values()) {
    contributingMomentIds.push(...ids.slice(0, COVER_STACK_SIZE));
  }

  if (contributingMomentIds.length === 0) return stacks;

  const assetRows = await selectInChunks(contributingMomentIds, (chunkIds) =>
    db
      .select({
        id: assets.id,
        momentId: assets.momentId,
        thumbnailKey: assets.thumbnailKey,
        originalKey: assets.originalKey,
      })
      .from(assets)
      .where(
        and(
          inArray(assets.momentId, chunkIds),
          eq(assets.status, "ready"),
          isNull(assets.deletedAt),
        ),
      )
      .orderBy(assets.momentId, assets.sortOrder, assets.createdAt),
  );

  // Only the leading photo of each moment feeds an album cover.
  const firstAssetOf = new Map<string, CoverAsset>();
  for (const row of assetRows) {
    if (!firstAssetOf.has(row.momentId)) firstAssetOf.set(row.momentId, row);
  }

  await Promise.all(
    [...momentsByAlbum.entries()].map(async ([albumId, ids]) => {
      const photos: string[] = [];
      for (const momentId of ids) {
        if (photos.length === COVER_STACK_SIZE) break;
        const asset = firstAssetOf.get(momentId);
        const url = asset ? await signedCoverUrl(env, asset) : null;
        if (url) photos.push(url);
      }
      stacks.set(albumId, photos);
    }),
  );

  return stacks;
}

async function countMoments(
  db: Database,
  albumIds: string[],
): Promise<Map<string, number>> {
  if (albumIds.length === 0) return new Map();

  const rows = await selectInChunks(albumIds, (chunkIds) =>
    db
      .select({ albumId: moments.albumId, count: sql<number>`count(*)` })
      .from(moments)
      .where(
        and(
          inArray(moments.albumId, chunkIds),
          isNull(moments.deletedAt),
          eq(moments.status, "active"),
        ),
      )
      .groupBy(moments.albumId),
  );

  return new Map(rows.map((row) => [row.albumId, Number(row.count)]));
}

async function countPhotos(
  db: Database,
  albumIds: string[],
): Promise<Map<string, number>> {
  if (albumIds.length === 0) return new Map();

  const rows = await selectInChunks(albumIds, (chunkIds) =>
    db
      .select({ albumId: moments.albumId, count: sql<number>`count(*)` })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .where(
        and(
          inArray(moments.albumId, chunkIds),
          isNull(moments.deletedAt),
          eq(moments.status, "active"),
          isNull(assets.deletedAt),
          eq(assets.status, "ready"),
        ),
      )
      .groupBy(moments.albumId),
  );

  return new Map(rows.map((row) => [row.albumId, Number(row.count)]));
}

export interface LibraryTotals {
  albums: number;
  moments: number;
  photos: number;
}

export interface AlbumListPage {
  items: AlbumSummary[];
  nextCursor: string | null;
  /** Only computed for the first page — later pages reuse what the client has. */
  totals: LibraryTotals | null;
}

/** Library-wide counters for the albums page header (one pass, no inArray). */
async function loadLibraryTotals(db: Database, userId: string): Promise<LibraryTotals> {
  const [albumRow, momentRow, photoRow] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(albums)
      .where(and(eq(albums.userId, userId), isNull(albums.deletedAt))),
    db
      .select({ count: sql<number>`count(*)` })
      .from(moments)
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          eq(moments.status, "active"),
          isNull(moments.deletedAt),
          isNull(albums.deletedAt),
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
          eq(assets.status, "ready"),
          eq(moments.status, "active"),
          isNull(assets.deletedAt),
          isNull(moments.deletedAt),
          isNull(albums.deletedAt),
        ),
      ),
  ]);

  return {
    albums: Number(albumRow[0]?.count ?? 0),
    moments: Number(momentRow[0]?.count ?? 0),
    photos: Number(photoRow[0]?.count ?? 0),
  };
}

export async function listAlbums(
  env: Env,
  db: Database,
  userId: string,
  options: { limit?: string | null; cursor?: string | null } = {},
): Promise<AlbumListPage> {
  const limit = parseLimit(options.limit);
  const cursor = decodeCursor(options.cursor, albumsCursorSchema);

  // `updatedAt` ties are common after a batch update, so `id` completes the key.
  const pageFilter = cursor
    ? sql`(${albums.updatedAt}, ${albums.id}) < (${cursor.u}, ${cursor.i})`
    : undefined;

  const rows = await db
    .select()
    .from(albums)
    .where(and(eq(albums.userId, userId), isNull(albums.deletedAt), pageFilter))
    .orderBy(desc(albums.updatedAt), desc(albums.id))
    .limit(limit + 1);

  const pageRows = rows.slice(0, limit);
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    rows.length > limit && lastRow
      ? encodeCursor({ u: lastRow.updatedAt, i: lastRow.id })
      : null;

  if (pageRows.length === 0) {
    return {
      items: [],
      nextCursor: null,
      totals: cursor ? null : { albums: 0, moments: 0, photos: 0 },
    };
  }

  const albumIds = pageRows.map((row) => row.id);
  const [momentCounts, photoCounts, covers, coverStacks, preferences, totals] =
    await Promise.all([
      countMoments(db, albumIds),
      countPhotos(db, albumIds),
      loadCoverMap(
        env,
        db,
        userId,
        pageRows.map((row) => row.coverAssetId),
      ),
      loadAlbumCoverStacks(env, db, albumIds),
      db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get(),
      cursor ? Promise.resolve(null) : loadLibraryTotals(db, userId),
    ]);

  // `featured` is the album the user pinned, nothing more: with no pin the
  // featured page falls back to the most recently updated album on its own, and
  // a badge on a card must never claim a choice the user did not make.
  const featuredId = preferences?.featuredAlbumId ?? null;

  const items = pageRows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    coverAssetId: row.coverAssetId,
    coverUrl: row.coverAssetId ? (covers.get(row.coverAssetId) ?? null) : null,
    coverImages: coverStacks.get(row.id) ?? [],
    momentCount: momentCounts.get(row.id) ?? 0,
    photoCount: photoCounts.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    featured: row.id === featuredId,
  }));

  return { items, nextCursor, totals };
}

export async function getAlbum(
  env: Env,
  db: Database,
  userId: string,
  albumId: string,
): Promise<AlbumSummary> {
  const album = await getOwnedAlbum(db, userId, albumId);

  const [momentCounts, photoCounts, covers, coverStacks, preferences] = await Promise.all(
    [
      countMoments(db, [albumId]),
      countPhotos(db, [albumId]),
      loadCoverMap(env, db, userId, [album.coverAssetId]),
      loadAlbumCoverStacks(env, db, [albumId]),
      db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get(),
    ],
  );

  return {
    id: album.id,
    title: album.title,
    description: album.description,
    coverAssetId: album.coverAssetId,
    coverUrl: album.coverAssetId ? (covers.get(album.coverAssetId) ?? null) : null,
    coverImages: coverStacks.get(albumId) ?? [],
    momentCount: momentCounts.get(albumId) ?? 0,
    photoCount: photoCounts.get(albumId) ?? 0,
    createdAt: album.createdAt,
    updatedAt: album.updatedAt,
    featured: preferences?.featuredAlbumId === albumId,
  };
}

export async function createAlbum(
  env: Env,
  db: Database,
  userId: string,
  input: { title: string; description?: string },
): Promise<string> {
  await assertCanCreateAlbum(env, db, userId);

  const now = Date.now();
  const albumId = crypto.randomUUID();

  await runBatch(db, [
    db.insert(albums).values({
      id: albumId,
      userId,
      title: input.title,
      description: input.description ?? null,
      createdAt: now,
      updatedAt: now,
    }),
    db
      .insert(userPreferences)
      .values({ userId, featuredAlbumId: null, createdAt: now, updatedAt: now })
      .onConflictDoNothing(),
  ]);

  return albumId;
}

export async function updateAlbum(
  db: Database,
  userId: string,
  albumId: string,
  patch: { title?: string; description?: string | null; coverAssetId?: string | null },
): Promise<void> {
  await getOwnedAlbum(db, userId, albumId);

  if (patch.coverAssetId) {
    await assertAlbumCoverValid(db, albumId, patch.coverAssetId);
  }

  await db
    .update(albums)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.coverAssetId !== undefined ? { coverAssetId: patch.coverAssetId } : {}),
      updatedAt: Date.now(),
    })
    .where(and(eq(albums.id, albumId), eq(albums.userId, userId)));
}

export async function setFeaturedAlbum(
  db: Database,
  userId: string,
  albumId: string,
): Promise<void> {
  await getOwnedAlbum(db, userId, albumId);
  const now = Date.now();

  await db
    .insert(userPreferences)
    .values({ userId, featuredAlbumId: albumId, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { featuredAlbumId: albumId, updatedAt: now },
    });
}

/**
 * Statements that move an album and everything still alive inside it into the
 * trash, without executing them. Split out so callers can commit the change
 * together with their own bookkeeping in one `batch()`.
 *
 * Status is preserved while trashed so a restore brings rows back exactly as
 * they were (a draft stays a draft). Children deleted earlier keep their own
 * trash root and are never resurrected by this deletion. No R2 jobs are
 * enqueued here — objects stay until the trash is purged.
 */
export async function buildAlbumTrashStatements(
  db: Database,
  album: AlbumRow,
  now: number,
): Promise<{ statements: unknown[]; assetCount: number }> {
  const albumId = album.id;
  const userId = album.userId;

  const albumMoments = await db
    .select({ id: moments.id })
    .from(moments)
    .where(and(eq(moments.albumId, albumId), isNull(moments.deletedAt)));

  const momentIds = albumMoments.map((row) => row.id);
  const albumAssets = momentIds.length
    ? await selectInChunks(momentIds, (chunkIds) =>
        db
          .select({ id: assets.id })
          .from(assets)
          .where(and(inArray(assets.momentId, chunkIds), isNull(assets.deletedAt))),
      )
    : [];

  const statements: unknown[] = [
    db
      .update(albums)
      .set({ deletedAt: now, trashRootId: albumId, updatedAt: now })
      .where(and(eq(albums.id, albumId), eq(albums.userId, userId))),
    db
      .update(userPreferences)
      .set({ featuredAlbumId: null, updatedAt: now })
      .where(
        and(
          eq(userPreferences.userId, userId),
          eq(userPreferences.featuredAlbumId, albumId),
        ),
      ),
  ];

  // 90 ids + 3 SET values stays under D1's 100 bound parameters.
  for (const ids of chunk(momentIds)) {
    statements.push(
      db
        .update(moments)
        .set({ deletedAt: now, trashRootId: albumId, updatedAt: now })
        .where(inArray(moments.id, ids)),
    );
  }

  for (const ids of chunk(albumAssets.map((asset) => asset.id))) {
    statements.push(
      db
        .update(assets)
        .set({ deletedAt: now, trashRootId: albumId, updatedAt: now })
        .where(inArray(assets.id, ids)),
    );
  }

  return { statements, assetCount: albumAssets.length };
}

/**
 * Permanent deletion: every descendant is retired regardless of its previous
 * state and every object key becomes a `storage_deletion_jobs` row for the cron.
 * Used by the admin console (which bypasses the trash), manual trash purge and
 * the expiry cron. The root's trash marker is cleared in the same batch, and
 * `reconcileTrashFragments` finishes whatever a partial batch leaves behind.
 */
export async function buildAlbumPurgeStatements(
  db: Database,
  album: AlbumRow,
  now: number,
): Promise<{ statements: unknown[]; assetCount: number }> {
  const albumId = album.id;
  const userId = album.userId;

  const albumMoments = await db
    .select({ id: moments.id })
    .from(moments)
    .where(eq(moments.albumId, albumId));

  const momentIds = albumMoments.map((row) => row.id);
  const albumAssets = momentIds.length
    ? await selectInChunks(momentIds, (chunkIds) =>
        db
          .select({
            id: assets.id,
            originalKey: assets.originalKey,
            thumbnailKey: assets.thumbnailKey,
          })
          .from(assets)
          .where(inArray(assets.momentId, chunkIds)),
      )
    : [];

  const statements: unknown[] = [
    db
      .update(albums)
      .set({
        deletedAt: sql`coalesce(${albums.deletedAt}, ${now})`,
        trashRootId: null,
        updatedAt: now,
      })
      .where(and(eq(albums.id, albumId), eq(albums.userId, userId))),
    db
      .update(userPreferences)
      .set({ featuredAlbumId: null, updatedAt: now })
      .where(
        and(
          eq(userPreferences.userId, userId),
          eq(userPreferences.featuredAlbumId, albumId),
        ),
      ),
  ];

  // 90 ids + 4 SET values stays under D1's 100 bound parameters.
  for (const ids of chunk(momentIds)) {
    statements.push(
      db
        .update(moments)
        .set({
          deletedAt: sql`coalesce(${moments.deletedAt}, ${now})`,
          trashRootId: null,
          status: "deleting",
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
          deletedAt: sql`coalesce(${assets.deletedAt}, ${now})`,
          trashRootId: null,
          status: "deleting",
          updatedAt: now,
        })
        .where(inArray(assets.id, ids)),
    );
  }

  for (const asset of albumAssets) {
    statements.push(...enqueueAssetDeletionJobs(db, asset, now));
  }

  return { statements, assetCount: albumAssets.length };
}

/**
 * User deletion moves the album into the trash; R2 objects are only queued for
 * deletion when the trash is purged (manually or after the retention window).
 *
 * Chunked statements mean a partial failure can leave assets un-flagged; the
 * cleanup cron reconciles those (see `reconcileDeletedContainers`), which is why
 * the album is marked first and cleanup follows, never the reverse.
 */
export async function deleteAlbum(
  db: Database,
  userId: string,
  albumId: string,
): Promise<void> {
  const album = await getOwnedAlbum(db, userId, albumId);
  const { statements, assetCount } = await buildAlbumTrashStatements(
    db,
    album,
    Date.now(),
  );

  await runBatch(db, statements);
  console.log(
    JSON.stringify({
      event: "album.trashed",
      albumId,
      userId,
      assets: assetCount,
    }),
  );
}
