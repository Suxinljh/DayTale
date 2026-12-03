import { and, eq, isNull, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments, userPreferences } from "@db/schema";
import type { SettingsPayload } from "@shared/types";
import { getOwnedAlbum } from "@worker/services/permission.service";

export async function getSettings(
  db: Database,
  userId: string,
): Promise<SettingsPayload> {
  const [preferences, storage] = await Promise.all([
    db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get(),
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
          isNull(albums.deletedAt),
          isNull(moments.deletedAt),
          isNull(assets.deletedAt),
          eq(assets.status, "ready"),
        ),
      )
      .get(),
  ]);

  return {
    featuredAlbumId: preferences?.featuredAlbumId ?? null,
    storage: {
      photoCount: Number(storage?.photoCount ?? 0),
      bytesUsed: Number(storage?.bytesUsed ?? 0),
    },
  };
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
