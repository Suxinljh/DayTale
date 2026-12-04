import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { assets, moments, storageDeletionJobs } from "@db/schema";
import { numberFromEnv } from "@worker/lib/validate";
import { deleteObject } from "@worker/storage/r2-client";
import type { Env } from "@worker/types";

const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;

/**
 * Drains due R2 deletion jobs. Idempotent: a missing object counts as success,
 * and failures are retried with exponential backoff instead of being dropped.
 */
export async function processDeletionJobs(
  env: Env,
  db: Database,
  limit = 25,
): Promise<void> {
  const now = Date.now();
  const jobs = await db
    .select()
    .from(storageDeletionJobs)
    .where(
      and(
        inArray(storageDeletionJobs.status, ["pending", "failed"]),
        lte(storageDeletionJobs.nextAttemptAt, now),
      ),
    )
    .limit(limit);

  for (const job of jobs) {
    await db
      .update(storageDeletionJobs)
      .set({ status: "processing", updatedAt: Date.now() })
      .where(eq(storageDeletionJobs.id, job.id));

    try {
      await deleteObject(env, job.objectKey);
      const doneAt = Date.now();
      await db
        .update(storageDeletionJobs)
        .set({
          status: "done",
          completedAt: doneAt,
          updatedAt: doneAt,
          attemptCount: job.attemptCount + 1,
          lastError: null,
        })
        .where(eq(storageDeletionJobs.id, job.id));
    } catch (error) {
      const attemptCount = job.attemptCount + 1;
      const backoff = Math.min(2 ** attemptCount * 60_000, MAX_BACKOFF_MS);
      await db
        .update(storageDeletionJobs)
        .set({
          status: "failed",
          attemptCount,
          nextAttemptAt: Date.now() + backoff,
          lastError:
            error instanceof Error ? error.message.slice(0, 500) : "Unknown error",
          updatedAt: Date.now(),
        })
        .where(eq(storageDeletionJobs.id, job.id));
    }
  }
}

/**
 * Removes abandoned Draft Moments that never received a photo, so an empty
 * creation attempt does not live forever. Drafts with uploaded assets are kept
 * for the user to recover.
 */
export async function cleanupStaleDrafts(env: Env, db: Database): Promise<void> {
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
}
