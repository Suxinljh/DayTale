import { asc, gt, inArray, or } from "drizzle-orm";

import type { Database } from "@db/client";
import { assets } from "@db/schema";
import type {
  AdminMissingRef,
  AdminMissingResult,
  AdminReconcileResult,
  AdminStorageObject,
} from "@shared/types";
import { commitWithAudit } from "@worker/lib/audit";
import { chunk } from "@worker/lib/db-chunks";
import { ApiError } from "@worker/lib/errors";
import { parseLimit } from "@worker/lib/pagination";
import { enqueueDeletionJob } from "@worker/storage/deletion-jobs";
import { headObject } from "@worker/storage/r2-client";
import type { Env } from "@worker/types";

/** R2 `list` pages are capped at 1000 objects. */
const MAX_SCAN_PAGE = 500;

/** Two `inArray`s share one bind budget, so each side gets half of a chunk. */
const KEY_CHUNK = 45;

/**
 * Objects that were created recently may still be mid-upload: the presigned PUT
 * lands before `complete` writes the row. Enqueueing those would delete a photo
 * the user just uploaded.
 */
const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

async function referencedKeys(db: Database, keys: string[]): Promise<Set<string>> {
  const referenced = new Set<string>();
  if (keys.length === 0) return referenced;

  for (const keysChunk of chunk(keys, KEY_CHUNK)) {
    const rows = await db
      .select({ originalKey: assets.originalKey, thumbnailKey: assets.thumbnailKey })
      .from(assets)
      .where(
        or(
          inArray(assets.originalKey, keysChunk),
          inArray(assets.thumbnailKey, keysChunk),
        ),
      );
    for (const row of rows) {
      if (keysChunk.includes(row.originalKey)) referenced.add(row.originalKey);
      if (row.thumbnailKey && keysChunk.includes(row.thumbnailKey)) {
        referenced.add(row.thumbnailKey);
      }
    }
  }

  return referenced;
}

/**
 * Read-only orphan scan (PRD §5.6): one R2 page per call, compared against D1
 * on the same page so a scan of a large bucket never loads every key at once.
 * Nothing is written here — enqueueing is a separate, confirmed action.
 */
export async function reconcileStorage(
  env: Env,
  db: Database,
  options: { cursor?: string; limit?: number },
): Promise<AdminReconcileResult> {
  const limit = Math.min(options.limit ?? MAX_SCAN_PAGE, MAX_SCAN_PAGE);

  let listed: R2Objects;
  try {
    listed = await env.ALBUM_ASSETS.list({ limit, cursor: options.cursor });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "admin.reconcile_failed",
        message: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    throw new ApiError(503, "STORAGE_UNAVAILABLE", "对象存储暂时不可用，请稍后重试。");
  }

  const objects: AdminStorageObject[] = listed.objects.map((object) => ({
    key: object.key,
    size: object.size,
    uploadedAt: object.uploaded ? object.uploaded.getTime() : null,
  }));
  const referenced = await referencedKeys(
    db,
    objects.map((object) => object.key),
  );

  return {
    scanned: objects.length,
    nextCursor: listed.truncated ? (listed.cursor ?? null) : null,
    orphans: objects.filter((object) => !referenced.has(object.key)),
  };
}

/**
 * D1 rows whose bytes are gone (PRD §5.6, report only). Walks assets by id so a
 * caller can page through the whole table; two HEADs per asset keeps one call
 * well under the subrequest budget.
 */
export async function findMissingRefs(
  env: Env,
  db: Database,
  options: { cursor?: string; limit?: number },
): Promise<AdminMissingResult> {
  const limit = parseLimit(options.limit?.toString(), 20);

  const rows = await db
    .select({
      id: assets.id,
      originalKey: assets.originalKey,
      thumbnailKey: assets.thumbnailKey,
    })
    .from(assets)
    .where(options.cursor ? gt(assets.id, options.cursor) : undefined)
    .orderBy(asc(assets.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const missing: AdminMissingRef[] = [];

  for (const row of page) {
    const [original, thumbnail] = await Promise.all([
      headObject(env, row.originalKey),
      row.thumbnailKey ? headObject(env, row.thumbnailKey) : Promise.resolve(null),
    ]);
    if (!original) {
      missing.push({ assetId: row.id, key: row.originalKey, kind: "original" });
    }
    if (row.thumbnailKey && !thumbnail) {
      missing.push({ assetId: row.id, key: row.thumbnailKey, kind: "thumbnail" });
    }
  }

  return {
    nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    missing,
  };
}

/**
 * Confirmed orphan cleanup (PRD §5.6): every key is re-verified as unreferenced
 * and old enough, then queued for the cron. The console still never deletes
 * inline, and `object_key` uniqueness keeps a double-submit harmless.
 */
export async function enqueueOrphans(
  env: Env,
  db: Database,
  actorUserId: string,
  keys: string[],
): Promise<{ enqueued: number; skipped: number }> {
  const unique = [...new Set(keys)];
  const referenced = await referencedKeys(db, unique);
  if (referenced.size > 0) {
    throw new ApiError(409, "CONFLICT", "所选对象仍被照片记录引用，已拒绝入队。");
  }

  const now = Date.now();
  const statements: unknown[] = [];
  let enqueued = 0;
  let skipped = 0;

  for (const key of unique) {
    const object = await headObject(env, key);
    if (!object) {
      // Already gone — nothing left to delete.
      skipped += 1;
      continue;
    }
    if (isOrphanTooFresh(object.uploadedAt, now)) {
      throw new ApiError(
        422,
        "INVALID_STATE",
        "所选对象中有刚上传的文件，24 小时后再清理。",
      );
    }
    statements.push(enqueueDeletionJob(db, key, null, now));
    enqueued += 1;
  }

  await commitWithAudit(db, statements, {
    actorUserId,
    action: "orphan.enqueue",
    targetType: "storage",
    targetId: null,
    detail: { requested: unique.length, enqueued, skipped },
  });

  return { enqueued, skipped };
}

/** Test seam: the guard is a pure comparison over a timestamp. */
export function isOrphanTooFresh(uploadedAt: number | null, now: number): boolean {
  return Boolean(uploadedAt && now - uploadedAt < ORPHAN_MIN_AGE_MS);
}
