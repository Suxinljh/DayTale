import { and, desc, eq, lt, or } from "drizzle-orm";

import type { Database } from "@db/client";
import { deployments } from "@db/schema";
import {
  deploymentCommitsSchema,
  type DeploymentCommit,
} from "@shared/schemas/deployment";
import type { AdminDeployment } from "@shared/types";
import {
  decodeCursor,
  deploymentsCursorSchema,
  encodeCursor,
  parseLimit,
  type DeploymentsCursor,
} from "@worker/lib/pagination";

function parseCommits(raw: string): DeploymentCommit[] {
  try {
    const parsed = deploymentCommitsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export interface ListDeploymentsOptions {
  limit?: string | null;
  cursor?: string | null;
}

/**
 * Release history written by `scripts/release.mjs`, newest first
 * (Admin Console PRD §5.8). Read-only: nothing in the Worker writes here.
 */
export async function listDeployments(
  db: Database,
  options: ListDeploymentsOptions,
): Promise<{ items: AdminDeployment[]; nextCursor: string | null }> {
  const limit = parseLimit(options.limit, 20);
  const cursor = decodeCursor<DeploymentsCursor>(options.cursor, deploymentsCursorSchema);

  const rows = await db
    .select()
    .from(deployments)
    .where(
      cursor
        ? or(
            lt(deployments.deployedAt, cursor.d),
            and(eq(deployments.deployedAt, cursor.d), lt(deployments.id, cursor.i)),
          )
        : undefined,
    )
    .orderBy(desc(deployments.deployedAt), desc(deployments.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const items = (hasMore ? rows.slice(0, limit) : rows).map((row) => ({
    id: row.id,
    version: row.version,
    workerVersionId: row.workerVersionId,
    deployedAt: row.deployedAt,
    headSha: row.headSha,
    commits: parseCommits(row.commits),
  }));

  const last = items.at(-1);
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({ d: last.deployedAt, i: last.id } satisfies DeploymentsCursor)
        : null,
  };
}
