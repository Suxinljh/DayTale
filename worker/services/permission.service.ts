import { and, eq, isNull } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments } from "@db/schema";
import { notFound } from "@worker/lib/errors";

export async function getOwnedAlbum(db: Database, userId: string, albumId: string) {
  const album = await db
    .select()
    .from(albums)
    .where(and(eq(albums.id, albumId), eq(albums.userId, userId), isNull(albums.deletedAt)))
    .get();

  if (!album) throw notFound("Album not found.");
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

  if (!row) throw notFound("Moment not found.");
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

  if (!row) throw notFound("Photo not found.");
  return row;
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

  if (!row) throw notFound("Cover photo not found in this album.");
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

  if (!row) throw notFound("Cover photo not found in this moment.");
}
