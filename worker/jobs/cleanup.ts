import { createDb } from "@db/client";
import { cleanupRuns } from "@db/schema";
import type { Env } from "@worker/types";
import { processAccountDeletions } from "@worker/services/account-deletion.service";
import {
  cleanupAbandonedAssets,
  cleanupStaleDrafts,
  processDeletionJobs,
  purgeExpiredRows,
  reconcileDeletedContainers,
  reconcileTrashFragments,
} from "@worker/services/storage-cleanup.service";
import { purgeExpiredTrash } from "@worker/services/trash.service";

interface Stage {
  name: string;
  run: () => Promise<number>;
}

/**
 * Cron entry point. Order matters: drain queued deletions, reclaim uploads that
 * never completed, finish deletions a partial batch left behind, then tidy
 * abandoned drafts and expired bookkeeping rows.
 *
 * Each tick writes one `cleanup_runs` row so the console can answer "did the
 * cleanup actually run, and what did it do?" (Admin Console PRD §5.3). A stage
 * failure is recorded and the remaining stages still run: one broken stage must
 * not stop the queue from draining.
 */
export async function runCleanup(env: Env): Promise<void> {
  const db = createDb(env.DB);
  const startedAt = Date.now();

  const stages: Stage[] = [
    { name: "deletionJobs", run: () => processDeletionJobs(env, db) },
    // After the R2 queue drained, so an account's assets can move on in the
    // same tick instead of waiting another 10 minutes.
    { name: "accountDeletion", run: () => processAccountDeletions(db) },
    { name: "trashExpiry", run: () => purgeExpiredTrash(env, db) },
    { name: "abandonedAssets", run: () => cleanupAbandonedAssets(env, db) },
    { name: "deletedContainers", run: () => reconcileDeletedContainers(db) },
    { name: "trashFragments", run: () => reconcileTrashFragments(db) },
    { name: "staleDrafts", run: () => cleanupStaleDrafts(env, db) },
    {
      name: "expiredRows",
      run: async () => {
        await purgeExpiredRows(db);
        return 0;
      },
    },
  ];

  const stats: Record<string, { processed: number; failed: number }> = {};
  const errors: string[] = [];

  for (const stage of stages) {
    try {
      stats[stage.name] = { processed: await stage.run(), failed: 0 };
    } catch (error) {
      stats[stage.name] = { processed: 0, failed: 1 };
      errors.push(
        `${stage.name}: ${
          error instanceof Error ? error.message.slice(0, 200) : "Unknown error"
        }`,
      );
    }
  }

  const status =
    errors.length === 0 ? "ok" : errors.length < stages.length ? "partial" : "failed";

  try {
    await db.insert(cleanupRuns).values({
      id: crypto.randomUUID(),
      startedAt,
      finishedAt: Date.now(),
      status,
      stats: JSON.stringify(stats),
      errorSummary: errors.length ? errors.join(" | ").slice(0, 1000) : null,
    });
  } catch (error) {
    // Telemetry must never take down the job that produced it.
    console.error(
      JSON.stringify({
        event: "cleanup.run_log_failed",
        message: error instanceof Error ? error.message : "Unknown error",
      }),
    );
  }
}
