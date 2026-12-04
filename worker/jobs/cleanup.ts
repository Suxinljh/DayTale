import { createDb } from "@db/client";
import type { Env } from "@worker/types";
import {
  cleanupAbandonedAssets,
  cleanupStaleDrafts,
  processDeletionJobs,
  purgeExpiredRows,
  reconcileDeletedContainers,
} from "@worker/services/storage-cleanup.service";

/**
 * Cron entry point. Order matters: drain queued deletions, reclaim uploads that
 * never completed, finish deletions a partial batch left behind, then tidy
 * abandoned drafts and expired bookkeeping rows.
 */
export async function runCleanup(env: Env): Promise<void> {
  const db = createDb(env.DB);
  await processDeletionJobs(env, db);
  await cleanupAbandonedAssets(env, db);
  await reconcileDeletedContainers(db);
  await cleanupStaleDrafts(env, db);
  await purgeExpiredRows(db);
}
