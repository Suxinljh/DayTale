import { and, eq, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import {
  albums,
  assets,
  cleanupRuns,
  moments,
  otpSendQuota,
  storageDeletionJobs,
} from "@db/schema";
import { runBatch } from "@worker/lib/db-batch";
import { numberFromEnv } from "@worker/lib/validate";
import { enqueueAssetDeletionJobs } from "@worker/storage/deletion-jobs";
import { deleteObjects } from "@worker/storage/r2-client";
import type { Env } from "@worker/types";

const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;

/** A job stuck in `processing` for longer than this is assumed abandoned. */
const PROCESSING_TIMEOUT_MS = 10 * 60 * 1000;

/** R2 accepts up to 1000 keys per delete call; one batch of jobs per tick. */
const JOB_BATCH_SIZE = 100;

/**
 * Drains due R2 deletion jobs. Idempotent: a missing object counts as success,
 * and failures are retried with exponential backoff instead of being dropped.
 *
 * Jobs are deleted with one batched R2 call instead of one subrequest per
 * object, and the whole batch is claimed in a single D1 batch, so a tick costs a
 * handful of subrequests rather than `3 × limit`.
 */
export async function processDeletionJobs(
  env: Env,
  db: Database,
  limit = JOB_BATCH_SIZE,
): Promise<number> {
  const now = Date.now();
  const jobs = await db
    .select()
    .from(storageDeletionJobs)
    .where(
      or(
        and(
          inArray(storageDeletionJobs.status, ["pending", "failed"]),
          lte(storageDeletionJobs.nextAttemptAt, now),
        ),
        // A worker killed between "claim" and "write result" leaves the row in
        // `processing` forever unless it is re-claimable after a timeout.
        and(
          eq(storageDeletionJobs.status, "processing"),
          lte(storageDeletionJobs.updatedAt, now - PROCESSING_TIMEOUT_MS),
        ),
      ),
    )
    .limit(limit);

  if (jobs.length === 0) return 0;

  await runBatch(
    db,
    jobs.map((job) =>
      db
        .update(storageDeletionJobs)
        .set({ status: "processing", updatedAt: Date.now() })
        .where(eq(storageDeletionJobs.id, job.id)),
    ),
  );

  try {
    await deleteObjects(
      env,
      jobs.map((job) => job.objectKey),
    );
    const doneAt = Date.now();
    await runBatch(
      db,
      jobs.map((job) =>
        db
          .update(storageDeletionJobs)
          .set({
            status: "done",
            completedAt: doneAt,
            updatedAt: doneAt,
            attemptCount: job.attemptCount + 1,
            lastError: null,
          })
          .where(eq(storageDeletionJobs.id, job.id)),
      ),
    );
  } catch (error) {
    // The batch delete is all-or-nothing, so every job in it backs off together.
    const message =
      error instanceof Error ? error.message.slice(0, 500) : "Unknown error";
    await runBatch(
      db,
      jobs.map((job) => {
        const attemptCount = job.attemptCount + 1;
        const backoff = Math.min(2 ** attemptCount * 60_000, MAX_BACKOFF_MS);
        return db
          .update(storageDeletionJobs)
          .set({
            status: "failed",
            attemptCount,
            nextAttemptAt: Date.now() + backoff,
            lastError: message,
            updatedAt: Date.now(),
          })
          .where(eq(storageDeletionJobs.id, job.id));
      }),
    );
  }

  return jobs.length;
}

/**
 * Reclaims uploads that never became ready: an intent was issued, maybe bytes
 * were PUT, but `complete` never ran. Nothing else deletes those rows or their
 * objects, so without this the bucket grows silently.
 */
export async function cleanupAbandonedAssets(env: Env, db: Database): Promise<number> {
  const hours = numberFromEnv(env.UPLOAD_ABANDON_HOURS, 48);
  const cutoff = Date.now() - hours * 60 * 60 * 1000;

  const stale = await db
    .select({
      id: assets.id,
      originalKey: assets.originalKey,
      thumbnailKey: assets.thumbnailKey,
    })
    .from(assets)
    .where(
      and(
        inArray(assets.status, ["pending", "uploading", "failed"]),
        isNull(assets.deletedAt),
        lte(assets.createdAt, cutoff),
      ),
    )
    .limit(50);

  if (stale.length === 0) return 0;

  const now = Date.now();
  const statements: unknown[] = [];
  for (const asset of stale) {
    statements.push(
      db
        .update(assets)
        .set({ deletedAt: now, status: "deleting", updatedAt: now })
        .where(eq(assets.id, asset.id)),
      ...enqueueAssetDeletionJobs(db, asset, now),
    );
  }

  await runBatch(db, statements);
  console.log(JSON.stringify({ event: "assets.abandoned", count: stale.length }));
  return stale.length;
}

/**
 * Finishes deletions that a chunked batch could not complete: an album or
 * moment is deleted but some of its assets were never flagged, because the
 * Worker failed partway through a delete. Trash-aware: if the container is
 * still in the trash the orphan joins it (same root, status preserved); only
 * a purged or legacy container sends the orphan straight to R2 deletion.
 */
export async function reconcileDeletedContainers(
  db: Database,
  limit = 100,
): Promise<number> {
  const orphans = await db
    .select({
      id: assets.id,
      originalKey: assets.originalKey,
      thumbnailKey: assets.thumbnailKey,
      albumDeletedAt: albums.deletedAt,
      albumTrashRootId: albums.trashRootId,
      momentDeletedAt: moments.deletedAt,
      momentTrashRootId: moments.trashRootId,
    })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        isNull(assets.deletedAt),
        or(isNotNull(moments.deletedAt), isNotNull(albums.deletedAt)),
      ),
    )
    .limit(limit);

  if (orphans.length === 0) return 0;

  const now = Date.now();
  const statements: unknown[] = [];
  for (const orphan of orphans) {
    const trashRootId = orphan.albumDeletedAt
      ? orphan.albumTrashRootId
      : orphan.momentDeletedAt
        ? orphan.momentTrashRootId
        : null;

    if (trashRootId) {
      statements.push(
        db
          .update(assets)
          .set({ deletedAt: now, trashRootId, updatedAt: now })
          .where(eq(assets.id, orphan.id)),
      );
    } else {
      statements.push(
        db
          .update(assets)
          .set({ deletedAt: now, status: "deleting", updatedAt: now })
          .where(eq(assets.id, orphan.id)),
        ...enqueueAssetDeletionJobs(db, orphan, now),
      );
    }
  }

  await runBatch(db, statements);
  console.log(JSON.stringify({ event: "assets.reconciled", count: orphans.length }));
  return orphans.length;
}

/**
 * Heals trash fragments left by a partial batch: a child still carries a
 * `trashRootId` whose root has already left the trash. If the root was restored
 * the child follows it back to life; if the root was purged the child is purged
 * too. Without this pass a mid-batch failure could strand rows that no list
 * shows and no other stage ever revisits.
 */
export async function reconcileTrashFragments(db: Database, limit = 50): Promise<number> {
  const now = Date.now();
  const statements: unknown[] = [];

  const momentFragments = await db
    .select({
      id: moments.id,
      albumDeletedAt: albums.deletedAt,
    })
    .from(moments)
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        isNotNull(moments.trashRootId),
        ne(moments.trashRootId, moments.id),
        isNull(albums.trashRootId),
      ),
    )
    .limit(limit);

  for (const fragment of momentFragments) {
    statements.push(
      fragment.albumDeletedAt === null
        ? db
            .update(moments)
            .set({ deletedAt: null, trashRootId: null, updatedAt: now })
            .where(eq(moments.id, fragment.id))
        : db
            .update(moments)
            .set({ trashRootId: null, status: "deleting", updatedAt: now })
            .where(eq(moments.id, fragment.id)),
    );
  }

  const assetFragments = await db
    .select({
      id: assets.id,
      momentId: assets.momentId,
      trashRootId: assets.trashRootId,
      originalKey: assets.originalKey,
      thumbnailKey: assets.thumbnailKey,
      momentDeletedAt: moments.deletedAt,
      albumDeletedAt: albums.deletedAt,
    })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        isNotNull(assets.trashRootId),
        or(
          and(eq(assets.trashRootId, assets.momentId), isNull(moments.trashRootId)),
          and(ne(assets.trashRootId, assets.momentId), isNull(albums.trashRootId)),
        ),
      ),
    )
    .limit(limit);

  for (const fragment of assetFragments) {
    const rootDeletedAt =
      fragment.trashRootId === fragment.momentId
        ? fragment.momentDeletedAt
        : fragment.albumDeletedAt;

    if (rootDeletedAt === null) {
      statements.push(
        db
          .update(assets)
          .set({ deletedAt: null, trashRootId: null, updatedAt: now })
          .where(eq(assets.id, fragment.id)),
      );
    } else {
      statements.push(
        db
          .update(assets)
          .set({ trashRootId: null, status: "deleting", updatedAt: now })
          .where(eq(assets.id, fragment.id)),
        ...enqueueAssetDeletionJobs(db, fragment, now),
      );
    }
  }

  const count = momentFragments.length + assetFragments.length;
  if (count === 0) return 0;

  await runBatch(db, statements);
  console.log(JSON.stringify({ event: "trash.fragments_reconciled", count }));
  return count;
}

/**
 * Removes abandoned Draft Moments that never received a photo, so an empty
 * creation attempt does not live forever. Drafts with uploaded assets are kept
 * for the user to recover.
 */
export async function cleanupStaleDrafts(env: Env, db: Database): Promise<number> {
  const retentionDays = numberFromEnv(env.DRAFT_RETENTION_DAYS, 7);
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  const stale = await db
    .select({ id: moments.id })
    .from(moments)
    .where(
      and(
        eq(moments.status, "draft"),
        isNull(moments.deletedAt),
        lte(moments.createdAt, cutoff),
        sql`not exists (select 1 from ${assets} where ${assets.momentId} = ${moments.id})`,
      ),
    )
    .limit(50);

  for (const moment of stale) {
    await db.delete(moments).where(eq(moments.id, moment.id));
  }

  if (stale.length > 0) {
    console.log(JSON.stringify({ event: "drafts.cleaned", count: stale.length }));
  }

  return stale.length;
}

/** Bounds D1 growth: finished jobs, run history and stale OTP counters are spent. */
export async function purgeExpiredRows(db: Database): Promise<void> {
  const now = Date.now();

  await db
    .delete(storageDeletionJobs)
    .where(
      and(
        eq(storageDeletionJobs.status, "done"),
        lt(storageDeletionJobs.completedAt, now - 7 * 24 * 60 * 60 * 1000),
      ),
    );

  // `cleanup_runs` is telemetry: 90 days is plenty for "what happened lately".
  await db
    .delete(cleanupRuns)
    .where(lt(cleanupRuns.startedAt, now - 90 * 24 * 60 * 60 * 1000));

  await db
    .delete(otpSendQuota)
    .where(lt(otpSendQuota.windowStart, now - 24 * 60 * 60 * 1000));
}
