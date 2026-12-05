import { and, asc, desc, eq, gt, lt, or } from "drizzle-orm";

import type { Database } from "@db/client";
import { cleanupRuns, storageDeletionJobs } from "@db/schema";
import type { AdminCleanupRun, AdminDeletionJob } from "@shared/types";
import { commitWithAudit } from "@worker/lib/audit";
import { ApiError, notFound } from "@worker/lib/errors";
import {
  adminJobsCursorSchema,
  adminRunsCursorSchema,
  decodeCursor,
  encodeCursor,
  parseLimit,
  type AdminJobsCursor,
  type AdminRunsCursor,
} from "@worker/lib/pagination";

type JobStatus = AdminDeletionJob["status"];

/** Queue view, oldest due date first so the next cron tick is at the top. */
export async function listDeletionJobs(
  db: Database,
  options: { limit?: string | null; cursor?: string | null; status?: JobStatus },
): Promise<{ items: AdminDeletionJob[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 30);
  const cursor = decodeCursor<AdminJobsCursor>(options.cursor, adminJobsCursorSchema);

  const filters = [
    options.status ? eq(storageDeletionJobs.status, options.status) : undefined,
    cursor
      ? or(
          gt(storageDeletionJobs.nextAttemptAt, cursor.n),
          and(
            eq(storageDeletionJobs.nextAttemptAt, cursor.n),
            gt(storageDeletionJobs.id, cursor.i),
          ),
        )
      : undefined,
  ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter));

  const rows = await db
    .select()
    .from(storageDeletionJobs)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(asc(storageDeletionJobs.nextAttemptAt), asc(storageDeletionJobs.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const items: AdminDeletionJob[] = page.map((row) => ({
    id: row.id,
    objectKey: row.objectKey,
    assetId: row.assetId,
    status: row.status,
    attemptCount: row.attemptCount,
    nextAttemptAt: row.nextAttemptAt,
    lastError: row.lastError,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt,
  }));

  const last = page.at(-1);
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({
            n: last.nextAttemptAt,
            i: last.id,
          } satisfies AdminJobsCursor)
        : null,
  };
}

/**
 * Re-queues a failed job (PRD §5.3). The console never deletes inline: it only
 * resets `status` / `nextAttemptAt`, and the next cron tick performs the delete.
 */
export async function retryDeletionJob(
  db: Database,
  actorUserId: string,
  jobId: string,
): Promise<void> {
  const job = await db
    .select()
    .from(storageDeletionJobs)
    .where(eq(storageDeletionJobs.id, jobId))
    .get();

  if (!job) throw notFound("清理任务不存在。");
  if (job.status !== "failed") {
    throw new ApiError(422, "INVALID_STATE", "只有失败的任务可以重试。");
  }

  const now = Date.now();
  await commitWithAudit(
    db,
    [
      db
        .update(storageDeletionJobs)
        .set({ status: "pending", nextAttemptAt: now, updatedAt: now })
        .where(eq(storageDeletionJobs.id, jobId)),
    ],
    {
      actorUserId,
      action: "job.retry",
      targetType: "deletion_job",
      targetId: jobId,
      detail: { objectKey: job.objectKey, attemptCount: job.attemptCount },
    },
  );
}

function parseStats(raw: string): Record<string, { processed: number; failed: number }> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, { processed: number; failed: number }>)
      : {};
  } catch {
    return {};
  }
}

export function toCleanupRun(row: typeof cleanupRuns.$inferSelect): AdminCleanupRun {
  return {
    id: row.id,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    status: row.status as AdminCleanupRun["status"],
    stats: parseStats(row.stats),
    errorSummary: row.errorSummary,
  };
}

/** Cron history, newest first (PRD §5.3). */
export async function listCleanupRuns(
  db: Database,
  options: { limit?: string | null; cursor?: string | null },
): Promise<{ items: AdminCleanupRun[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 20);
  const cursor = decodeCursor<AdminRunsCursor>(options.cursor, adminRunsCursorSchema);

  const where = cursor
    ? or(
        lt(cleanupRuns.startedAt, cursor.s),
        and(eq(cleanupRuns.startedAt, cursor.s), lt(cleanupRuns.id, cursor.i)),
      )
    : undefined;

  const rows = await db
    .select()
    .from(cleanupRuns)
    .where(where)
    .orderBy(desc(cleanupRuns.startedAt), desc(cleanupRuns.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const items = page.map(toCleanupRun);
  const last = items.at(-1);

  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({ s: last.startedAt, i: last.id } satisfies AdminRunsCursor)
        : null,
  };
}
