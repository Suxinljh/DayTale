import { and, eq, isNotNull, isNull } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments } from "@db/schema";
import { notFound } from "@worker/lib/errors";

export async function getOwnedAlbum(db: Database, userId: string, albumId: string) {
  const album = await db
    .select()
    .from(albums)
    .where(
      and(eq(albums.id, albumId), eq(albums.userId, userId), isNull(albums.deletedAt)),
    )
    .get();

  if (!album) throw notFound("相册不存在。");
  return album;
}

export async function getOwnedMoment(db: Database, userId: string, momentId: string) {
  const row = await db
    .select({ moment: moments, album: albums })
    .from(moments)
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        eq(moments.id, momentId),
        eq(albums.userId, userId),
        isNull(moments.deletedAt),
        isNull(albums.deletedAt),
      ),
    )
    .get();

  if (!row) throw notFound("瞬间不存在。");
  return row;
}

export async function getOwnedAsset(db: Database, userId: string, assetId: string) {
  const row = await db
    .select({ asset: assets, moment: moments, album: albums })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        eq(assets.id, assetId),
        eq(albums.userId, userId),
        isNull(assets.deletedAt),
        isNull(moments.deletedAt),
        isNull(albums.deletedAt),
      ),
    )
    .get();

  if (!row) throw notFound("照片不存在。");
  return row;
}

/**
 * Same ownership chain as `getOwnedAsset`, but also returns retired assets.
 *
 * Only meant for explaining a failure after `getOwnedAsset` already said 404 —
 * it must never be used to serve or mutate a deleted asset. Ownership is still
 * proven, so telling the owner *why* their own photo vanished leaks nothing.
 */
export async function findOwnedAssetIncludingDeleted(
  db: Database,
  userId: string,
  assetId: string,
) {
  return db
    .select({ asset: assets, moment: moments, album: albums })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(and(eq(assets.id, assetId), eq(albums.userId, userId)))
    .get();
}

/** A cover must be a ready asset inside the album it belongs to. */
export async function assertAlbumCoverValid(
  db: Database,
  albumId: string,
  coverAssetId: string,
) {
  const row = await db
    .select({ id: assets.id })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .where(
      and(
        eq(assets.id, coverAssetId),
        eq(moments.albumId, albumId),
        eq(assets.status, "ready"),
        isNull(assets.deletedAt),
        isNull(moments.deletedAt),
      ),
    )
    .get();

  if (!row) throw notFound("这张封面照片不在该相册中。");
}

/** A moment cover must be a ready asset of that same moment. */
export async function assertMomentCoverValid(
  db: Database,
  momentId: string,
  coverAssetId: string,
) {
  const row = await db
    .select({ id: assets.id })
    .from(assets)
    .where(
      and(
        eq(assets.id, coverAssetId),
        eq(assets.momentId, momentId),
        eq(assets.status, "ready"),
        isNull(assets.deletedAt),
      ),
    )
    .get();

  if (!row) throw notFound("这张封面照片不在该瞬间中。");
}

/**
 * Trash variants: the row must be a deletion root still in the trash
 * (`trashRootId` = own id). Purged and legacy soft-deleted rows 404 like any
 * other missing resource. Parent containers are returned unfiltered so the
 * caller can explain "restore the parent first" instead of a bare 404.
 */
export async function getOwnedTrashedAlbum(
  db: Database,
  userId: string,
  albumId: string,
) {
  const album = await db
    .select()
    .from(albums)
    .where(
      and(
        eq(albums.id, albumId),
        eq(albums.userId, userId),
        isNotNull(albums.deletedAt),
        eq(albums.trashRootId, albums.id),
      ),
    )
    .get();

  if (!album) throw notFound("回收站里没有这个相册。");
  return album;
}

export async function getOwnedTrashedMoment(
  db: Database,
  userId: string,
  momentId: string,
) {
  const row = await db
    .select({ moment: moments, album: albums })
    .from(moments)
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        eq(moments.id, momentId),
        eq(albums.userId, userId),
        isNotNull(moments.deletedAt),
        eq(moments.trashRootId, moments.id),
      ),
    )
    .get();

  if (!row) throw notFound("回收站里没有这个瞬间。");
  return row;
}

export async function getOwnedTrashedAsset(
  db: Database,
  userId: string,
  assetId: string,
) {
  const row = await db
    .select({ asset: assets, moment: moments, album: albums })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        eq(assets.id, assetId),
        eq(albums.userId, userId),
        isNotNull(assets.deletedAt),
        eq(assets.trashRootId, assets.id),
      ),
    )
    .get();

  if (!row) throw notFound("回收站里没有这张照片。");
  return row;
}
