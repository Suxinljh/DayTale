import { and, eq, inArray, lte, or } from "drizzle-orm";

import { account, session, user, verification } from "@db/auth-schema";
import type { Database } from "@db/client";
import {
  accountDeletions,
  albums,
  assets,
  moments,
  storageDeletionJobs,
  userPreferences,
} from "@db/schema";
import type {
  AccountDeletionState,
  RequestAccountDeletionInput,
} from "@shared/schemas/account";
import { createAuth } from "@worker/auth/auth";
import { runBatch } from "@worker/lib/db-batch";
import { ApiError } from "@worker/lib/errors";
import { hasPassword } from "@worker/services/password.service";
import { enqueueAssetDeletionJobs } from "@worker/storage/deletion-jobs";
import type { Env } from "@worker/types";

/**
 * Account deletion (V2.0 iOS PRD §6.4, plan in `Account-Deletion-Plan.md`).
 *
 * The request is deliberately cheap: verify the password, record the intent and
 * revoke the credentials. Everything that touches R2 or hundreds of rows is the
 * `accountDeletion` cron stage's job, so a request can never fail halfway and
 * leave an account that is neither usable nor deletable.
 */

/** Assets handled per user per tick; each costs up to two R2 jobs. */
const ASSET_BATCH_SIZE = 100;

/** Deletion requests advanced per tick: a tick is every 10 minutes. */
const REQUEST_BATCH_SIZE = 3;

/** Retry backoff after a failed tick, in minutes (1 / 5 / 15 / 15 …). */
const RETRY_BACKOFF_MINUTES = [1, 5, 15];

const MAX_LAST_ERROR_LENGTH = 500;

export function deletionRetryDelayMs(attemptCount: number): number {
  const index = Math.min(Math.max(attemptCount - 1, 0), RETRY_BACKOFF_MINUTES.length - 1);
  return RETRY_BACKOFF_MINUTES[index] * 60 * 1000;
}

/**
 * Records the deletion request. Idempotent: a second call for the same user
 * leaves the existing row untouched.
 */
export async function requestAccountDeletion(
  env: Env,
  db: Database,
  headers: Headers,
  currentUser: { id: string; role?: string | null },
  input: RequestAccountDeletionInput,
): Promise<AccountDeletionState> {
  if (currentUser.role === "admin") {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "管理员账号不能自助注销，请先在管理台停用账号并移交权限。",
    );
  }

  // Deletion is password-only by decision (plan §0.2): an account without a
  // credential must set one first, which the client enforces on first sign-in.
  if (!(await hasPassword(db, currentUser.id))) {
    throw new ApiError(422, "INVALID_STATE", "该账号还没有密码，请先设置密码再注销。");
  }

  await verifyCurrentPassword(env, headers, input.password);

  const now = Date.now();
  await db
    .insert(accountDeletions)
    .values({
      userId: currentUser.id,
      requestedAt: now,
      status: "pending",
      attemptCount: 0,
      nextAttemptAt: 0,
    })
    .onConflictDoNothing();

  const row = await db
    .select()
    .from(accountDeletions)
    .where(eq(accountDeletions.userId, currentUser.id))
    .get();

  // The account becomes unusable immediately: no session survives, so a stolen
  // bearer token cannot be used to cancel or duplicate the request either.
  await runBatch(db, [
    db.delete(session).where(eq(session.userId, currentUser.id)),
    db.delete(account).where(eq(account.userId, currentUser.id)),
  ]);

  console.log(
    JSON.stringify({
      event: "account.deletion.requested",
      userId: currentUser.id,
      requestedAt: row?.requestedAt ?? now,
    }),
  );

  return { requestedAt: row?.requestedAt ?? now, status: row?.status ?? "pending" };
}

async function verifyCurrentPassword(
  env: Env,
  headers: Headers,
  password: string,
): Promise<void> {
  const auth = createAuth(env);
  try {
    await auth.api.verifyPassword({ body: { password }, headers });
  } catch (error) {
    const code = (error as { body?: { code?: string } })?.body?.code;
    if (code === "INVALID_PASSWORD") {
      throw new ApiError(401, "UNAUTHENTICATED", "当前密码不正确。");
    }
    throw new ApiError(500, "INTERNAL_ERROR", "没能校验密码，请再试一次。");
  }
}

/**
 * Cron stage: advances up to `limit` requests. Each tick does one bounded step
 * per user so a large library never blows the Worker's subrequest budget:
 *
 * 1. queued assets → wait for their R2 jobs, then drop the rows;
 * 2. no assets left → hard-delete moments, albums and preferences;
 * 3. auth rows last, so "user missing" always means "everything is gone".
 */
export async function processAccountDeletions(
  db: Database,
  limit = REQUEST_BATCH_SIZE,
): Promise<number> {
  const now = Date.now();
  const due = await db
    .select()
    .from(accountDeletions)
    .where(
      and(
        inArray(accountDeletions.status, ["pending", "cleaning"]),
        lte(accountDeletions.nextAttemptAt, now),
      ),
    )
    .limit(limit);

  let processed = 0;
  for (const row of due) {
    try {
      const done = await advanceAccountDeletion(db, row.userId, now);
      if (done) {
        await db
          .update(accountDeletions)
          .set({
            status: "done",
            finishedAt: Date.now(),
            nextAttemptAt: 0,
            lastError: null,
          })
          .where(eq(accountDeletions.userId, row.userId));
        console.log(
          JSON.stringify({ event: "account.deletion.completed", userId: row.userId }),
        );
      } else {
        await db
          .update(accountDeletions)
          .set({ status: "cleaning", nextAttemptAt: 0, lastError: null })
          .where(eq(accountDeletions.userId, row.userId));
      }
      processed += 1;
    } catch (error) {
      const attemptCount = row.attemptCount + 1;
      await db
        .update(accountDeletions)
        .set({
          status: "cleaning",
          attemptCount,
          nextAttemptAt: Date.now() + deletionRetryDelayMs(attemptCount),
          lastError:
            error instanceof Error
              ? error.message.slice(0, MAX_LAST_ERROR_LENGTH)
              : "Unknown error",
        })
        .where(eq(accountDeletions.userId, row.userId));
      console.error(
        JSON.stringify({
          event: "account.deletion.failed",
          userId: row.userId,
          attemptCount,
          message: error instanceof Error ? error.message : "Unknown error",
        }),
      );
    }
  }

  return processed;
}

/** Returns true when the account is fully gone. */
async function advanceAccountDeletion(
  db: Database,
  userId: string,
  now: number,
): Promise<boolean> {
  const pendingAssets = await ownedAssets(db, userId);
  if (pendingAssets.length > 0) {
    await advanceAssets(db, pendingAssets, now);
    return false;
  }

  // Still waiting on R2 for assets deleted in an earlier tick? Their rows are
  // only dropped once the jobs finish, so an empty result means none.
  await deleteContainers(db, userId);
  await deleteAuthRows(db, userId);
  return true;
}

/** The user's assets, reachable through albums even when already soft-deleted. */
async function ownedAssets(db: Database, userId: string) {
  return db
    .select({
      id: assets.id,
      originalKey: assets.originalKey,
      thumbnailKey: assets.thumbnailKey,
    })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(eq(albums.userId, userId))
    .limit(ASSET_BATCH_SIZE);
}

/**
 * Queues every pending object and drops the rows whose queue already finished.
 * Deleting a row before its jobs finish would strand the R2 object with nothing
 * pointing at it, which is why the two conditions are checked per asset.
 */
async function advanceAssets(
  db: Database,
  pendingAssets: { id: string; originalKey: string; thumbnailKey: string | null }[],
  now: number,
): Promise<void> {
  const ids = pendingAssets.map((asset) => asset.id);
  const jobs = await db
    .select({
      assetId: storageDeletionJobs.assetId,
      status: storageDeletionJobs.status,
    })
    .from(storageDeletionJobs)
    .where(inArray(storageDeletionJobs.assetId, ids));

  const states = new Map<string, { total: number; unfinished: number }>();
  for (const job of jobs) {
    if (!job.assetId) continue;
    const state = states.get(job.assetId) ?? { total: 0, unfinished: 0 };
    state.total += 1;
    if (job.status !== "done") state.unfinished += 1;
    states.set(job.assetId, state);
  }

  const statements: unknown[] = [];
  const settledIds: string[] = [];

  for (const asset of pendingAssets) {
    const state = states.get(asset.id);
    if (state) {
      if (state.unfinished === 0) settledIds.push(asset.id);
      continue;
    }
    // First sighting: queue both objects and mark the row as on its way out.
    statements.push(
      db
        .update(assets)
        .set({ status: "deleting", deletedAt: now, updatedAt: now })
        .where(eq(assets.id, asset.id)),
      ...enqueueAssetDeletionJobs(db, asset, now),
    );
  }

  for (let index = 0; index < settledIds.length; index += 50) {
    statements.push(
      db.delete(assets).where(inArray(assets.id, settledIds.slice(index, index + 50))),
    );
  }

  if (statements.length > 0) await runBatch(db, statements);
}

/** Moments, albums and preferences: no trash semantics once the account is gone. */
async function deleteContainers(db: Database, userId: string): Promise<void> {
  const ownedAlbums = await db
    .select({ id: albums.id })
    .from(albums)
    .where(eq(albums.userId, userId));
  const albumIds = ownedAlbums.map((album) => album.id);

  const statements: unknown[] = [];
  for (let index = 0; index < albumIds.length; index += 50) {
    statements.push(
      db
        .delete(moments)
        .where(inArray(moments.albumId, albumIds.slice(index, index + 50))),
    );
  }
  statements.push(
    db.delete(userPreferences).where(eq(userPreferences.userId, userId)),
    db.delete(albums).where(eq(albums.userId, userId)),
  );

  await runBatch(db, statements);
}

/**
 * Auth rows last: Better Auth's tables are generated, so they are cleaned here
 * by user id / email rather than through the CLI's schema.
 */
async function deleteAuthRows(db: Database, userId: string): Promise<void> {
  const accountRow = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .get();

  const statements: unknown[] = [
    db.delete(session).where(eq(session.userId, userId)),
    db.delete(account).where(eq(account.userId, userId)),
  ];

  if (accountRow?.email) {
    const email = accountRow.email;
    statements.push(
      db
        .delete(verification)
        .where(
          or(
            eq(verification.identifier, `sign-in-otp-${email}`),
            eq(verification.identifier, `forget-password-otp-${email}`),
            eq(verification.identifier, `email-verification-otp-${email}`),
          ),
        ),
    );
  }

  statements.push(db.delete(user).where(eq(user.id, userId)));
  await runBatch(db, statements);
}
