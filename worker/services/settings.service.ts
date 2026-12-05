import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments, userPreferences } from "@db/schema";
import type { PhotoLayout, SettingsPayload } from "@shared/types";
import type { Env } from "@worker/types";
import { getOwnedAlbum } from "@worker/services/permission.service";
import { accountStorageLimit } from "@worker/services/quota.service";

export async function getSettings(
  env: Env,
  db: Database,
  userId: string,
): Promise<SettingsPayload> {
  const ownedAssets = and(
    eq(albums.userId, userId),
    isNull(albums.deletedAt),
    isNull(moments.deletedAt),
    isNull(assets.deletedAt),
  );

  const [preferences, storage, pending, trashStorage, trashRoots] = await Promise.all([
    db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get(),
    db
      .select({
        photoCount: sql<number>`count(*)`,
        bytesUsed: sql<number>`coalesce(sum(${assets.size}), 0)`,
      })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(and(ownedAssets, eq(assets.status, "ready")))
      .get(),
    // Uploads that have not completed still reserve quota, so the page shows
    // them separately instead of pretending the space is free.
    db
      .select({
        photoCount: sql<number>`count(*)`,
        bytesUsed: sql<number>`coalesce(sum(${assets.size}), 0)`,
      })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(and(ownedAssets, inArray(assets.status, ["pending", "uploading", "failed"])))
      .get(),
    // Trash is outside the quota (deleting frees space immediately); these
    // numbers only show what a purge would reclaim from storage.
    db
      .select({
        photoCount: sql<number>`count(*)`,
        bytesUsed: sql<number>`coalesce(sum(${assets.size}), 0)`,
      })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          eq(albums.userId, userId),
          isNotNull(assets.deletedAt),
          isNotNull(assets.trashRootId),
        ),
      )
      .get(),
    countTrashRoots(db, userId),
  ]);

  return {
    featuredAlbumId: preferences?.featuredAlbumId ?? null,
    photoLayout: preferences?.photoLayout ?? "grid",
    storage: {
      photoCount: Number(storage?.photoCount ?? 0),
      bytesUsed: Number(storage?.bytesUsed ?? 0),
      bytesLimit: accountStorageLimit(env),
      pendingPhotoCount: Number(pending?.photoCount ?? 0),
      pendingBytes: Number(pending?.bytesUsed ?? 0),
      trashItemCount: trashRoots,
      trashPhotoCount: Number(trashStorage?.photoCount ?? 0),
      trashBytes: Number(trashStorage?.bytesUsed ?? 0),
    },
  };
}

/** Deletion roots currently in the trash (albums + moments + single photos). */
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

export async function updateFeaturedAlbum(
  db: Database,
  userId: string,
  featuredAlbumId: string | null,
): Promise<void> {
  if (featuredAlbumId) {
    await getOwnedAlbum(db, userId, featuredAlbumId);
  }

  const now = Date.now();
  await db
    .insert(userPreferences)
    .values({ userId, featuredAlbumId, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { featuredAlbumId, updatedAt: now },
    });
}

/**
 * The photo layout is a plain preference, so the write is an upsert against the
 * same one-row-per-user table the featured album uses — either field can be
 * written without the other being sent.
 */
export async function updatePhotoLayout(
  db: Database,
  userId: string,
  photoLayout: PhotoLayout,
): Promise<void> {
  const now = Date.now();
  await db
    .insert(userPreferences)
    .values({ userId, photoLayout, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { photoLayout, updatedAt: now },
    });
}

/**
 * Un-pinning is idempotent and album-scoped: a stale request must not clear a
 * pin the user has since moved to another album.
 */
export async function clearFeaturedAlbum(
  db: Database,
  userId: string,
  albumId: string,
): Promise<void> {
  await getOwnedAlbum(db, userId, albumId);

  await db
    .update(userPreferences)
    .set({ featuredAlbumId: null, updatedAt: Date.now() })
    .where(
      and(
        eq(userPreferences.userId, userId),
        eq(userPreferences.featuredAlbumId, albumId),
      ),
    );
}
