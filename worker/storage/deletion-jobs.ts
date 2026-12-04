import { storageDeletionJobs } from "@db/schema";
import type { Database } from "@db/client";

/**
 * R2 objects are deleted by the cron, never inline. Every path that gives up on
 * an object (asset deleted, upload rejected, container deleted) enqueues one row
 * per key here; `objectKey` is unique, so repeat attempts collapse into one job.
 */
export function enqueueDeletionJob(
  db: Database,
  objectKey: string,
  assetId: string | null,
  now: number,
) {
  return db
    .insert(storageDeletionJobs)
    .values({
      id: crypto.randomUUID(),
      objectKey,
      assetId,
      status: "pending",
      attemptCount: 0,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

/** Enqueues both objects of an asset, skipping the absent thumbnail. */
export function enqueueAssetDeletionJobs(
  db: Database,
  asset: { id: string; originalKey: string; thumbnailKey: string | null },
  now: number,
) {
  return [asset.originalKey, asset.thumbnailKey]
    .filter((key): key is string => Boolean(key))
    .map((key) => enqueueDeletionJob(db, key, asset.id, now));
}
