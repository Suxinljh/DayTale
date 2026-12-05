import type { Database } from "@db/client";
import { adminAuditLogs } from "@db/schema";
import { runBatch } from "@worker/lib/db-batch";

/**
 * Console audit trail (Admin Console PRD §5.4 / §9.2).
 *
 * The insert is built as a statement, not executed, so the caller can put the
 * business change and its audit row into the same D1 `batch()`: D1 has no
 * interactive transactions, and an audit row that commits while the change
 * fails (or vice versa) is worse than no audit at all.
 *
 * `detail` must already be sanitised by the caller — no passwords, no session
 * tokens, no signed URLs.
 */
export interface AuditEntry {
  actorUserId: string;
  action: string;
  targetType: "user" | "album" | "moment" | "asset" | "deletion_job" | "storage";
  targetId?: string | null;
  detail?: Record<string, unknown> | null;
}

export function auditStatement(db: Database, entry: AuditEntry) {
  return db.insert(adminAuditLogs).values({
    id: crypto.randomUUID(),
    actorUserId: entry.actorUserId,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    detail: entry.detail ? JSON.stringify(entry.detail) : null,
    createdAt: Date.now(),
  });
}

/** Commits the business statements and the audit row together. */
export async function commitWithAudit(
  db: Database,
  statements: unknown[],
  entry: AuditEntry,
): Promise<void> {
  await runBatch(db, [...statements, auditStatement(db, entry)]);
}
