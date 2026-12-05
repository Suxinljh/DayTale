import { and, count, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { user } from "@db/auth-schema";
import { albums, assets, cleanupRuns, moments, storageDeletionJobs } from "@db/schema";
import type { AdminCleanupRun, AdminOverview, AdminTrendPoint } from "@shared/types";
import { numberFromEnv } from "@worker/lib/validate";

const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_DAYS = 30;

function toDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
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

function toCleanupRun(row: typeof cleanupRuns.$inferSelect): AdminCleanupRun {
  return {
    id: row.id,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    status: row.status,
    stats: parseStats(row.stats),
    errorSummary: row.errorSummary,
  };
}

/**
 * Dashboard aggregates (PRD §5.1).
 *
 * Every number is a cheap D1 aggregate over an indexed column; none of them is
 * needed to the second, so the console simply reads them per request instead of
 * introducing a rollup table.
 */
export async function getOverview(env: { DRAFT_RETENTION_DAYS?: string }, db: Database) {
  const now = Date.now();
  const weekAgo = now - 7 * DAY_MS;
  const trendStart = now - (TREND_DAYS - 1) * DAY_MS;
  const trendStartDay = new Date(trendStart);
  trendStartDay.setUTCHours(0, 0, 0, 0);
  const since = trendStartDay.getTime();

  const retentionDays = numberFromEnv(env.DRAFT_RETENTION_DAYS, 7);
  const draftCutoff = now - retentionDays * DAY_MS;

  const [
    totalUsers,
    newUsers,
    albumCount,
    momentCount,
    photoCount,
    storageRow,
    jobRows,
    staleDrafts,
    lastRunRows,
    uploadRows,
    signupRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(user),
    db
      .select({ value: count() })
      .from(user)
      .where(gte(user.createdAt, new Date(weekAgo))),
    db.select({ value: count() }).from(albums).where(isNull(albums.deletedAt)),
    db.select({ value: count() }).from(moments).where(isNull(moments.deletedAt)),
    db.select({ value: count() }).from(assets).where(isNull(assets.deletedAt)),
    db
      .select({ bytes: sql<number>`coalesce(sum(${assets.size}), 0)` })
      .from(assets)
      .where(and(eq(assets.status, "ready"), isNull(assets.deletedAt))),
    db
      .select({ status: storageDeletionJobs.status, value: count() })
      .from(storageDeletionJobs)
      .where(inArray(storageDeletionJobs.status, ["pending", "processing", "failed"]))
      .groupBy(storageDeletionJobs.status),
    db
      .select({ value: count() })
      .from(moments)
      .where(
        and(
          eq(moments.status, "draft"),
          isNull(moments.deletedAt),
          lte(moments.createdAt, draftCutoff),
        ),
      ),
    db.select().from(cleanupRuns).orderBy(desc(cleanupRuns.startedAt)).limit(1),
    db
      .select({
        day: sql<string>`date(${assets.createdAt} / 1000, 'unixepoch')`,
        value: count(),
      })
      .from(assets)
      .where(and(isNull(assets.deletedAt), gte(assets.createdAt, since)))
      .groupBy(sql`1`),
    db
      .select({
        day: sql<string>`date(${user.createdAt} / 1000, 'unixepoch')`,
        value: count(),
      })
      .from(user)
      .where(gte(user.createdAt, new Date(since)))
      .groupBy(sql`1`),
  ]);

  const jobCounts = { pending: 0, processing: 0, failed: 0 };
  for (const row of jobRows) {
    if (
      row.status === "pending" ||
      row.status === "processing" ||
      row.status === "failed"
    ) {
      jobCounts[row.status] = row.value;
    }
  }

  const uploadsByDay = new Map(uploadRows.map((row) => [row.day, row.value]));
  const signupsByDay = new Map(signupRows.map((row) => [row.day, row.value]));
  const trend: AdminTrendPoint[] = [];
  for (let offset = TREND_DAYS - 1; offset >= 0; offset -= 1) {
    const day = toDay(now - offset * DAY_MS);
    trend.push({
      day,
      uploads: uploadsByDay.get(day) ?? 0,
      signups: signupsByDay.get(day) ?? 0,
    });
  }

  const overview: AdminOverview = {
    users: {
      total: totalUsers[0]?.value ?? 0,
      newLast7Days: newUsers[0]?.value ?? 0,
    },
    content: {
      albums: albumCount[0]?.value ?? 0,
      moments: momentCount[0]?.value ?? 0,
      photos: photoCount[0]?.value ?? 0,
    },
    storage: {
      bytesUsed: Number(storageRow[0]?.bytes ?? 0),
      orphanJobs: jobCounts.pending + jobCounts.processing + jobCounts.failed,
    },
    cleanup: {
      ...jobCounts,
      staleDrafts: staleDrafts[0]?.value ?? 0,
      lastRun: lastRunRows[0] ? toCleanupRun(lastRunRows[0]) : null,
    },
    trend,
  };

  return overview;
}
