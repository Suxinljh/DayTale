import { createDb } from "@db/client";
import type { Env } from "@worker/types";
import {
  cleanupStaleDrafts,
  processDeletionJobs,
} from "@worker/services/storage-cleanup.service";

/** Cron entry point: drain R2 deletion jobs, then tidy abandoned drafts. */
export async function runCleanup(env: Env): Promise<void> {
  const db = createDb(env.DB);
  await processDeletionJobs(env, db);
  await cleanupStaleDrafts(env, db);
}
