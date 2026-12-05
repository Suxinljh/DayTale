import { Hono } from "hono";

import { createDb } from "@db/client";
import { accessUrlsSchema } from "@shared/schemas/asset";
import {
  auditQuerySchema,
  banUserSchema,
  deletionJobStatusSchema,
  enqueueOrphansSchema,
  missingRefsSchema,
  reconcileSchema,
  resetPasswordSchema,
} from "@shared/schemas/admin";
import { listAuditLogs } from "@worker/services/admin/audit.service";
import { listDeployments } from "@worker/services/admin/deployments.service";
import {
  createAdminAccessUrls,
  deleteAdminAlbum,
  deleteAdminAsset,
  deleteAdminMoment,
  listAdminAlbums,
  listAdminAssets,
  listAdminMoments,
  restoreAdminAlbum,
  restoreAdminAsset,
  restoreAdminMoment,
} from "@worker/services/admin/content.service";
import {
  listCleanupRuns,
  listDeletionJobs,
  retryDeletionJob,
} from "@worker/services/admin/deletion-jobs.service";
import { getOverview } from "@worker/services/admin/overview.service";
import {
  enqueueOrphans,
  findMissingRefs,
  reconcileStorage,
} from "@worker/services/admin/storage.service";
import { getSystemInfo } from "@worker/services/admin/system-info.service";
import {
  banUser,
  getUserDetail,
  listUsers,
  resetUserPassword,
  revokeUserSessions,
  unbanUser,
} from "@worker/services/admin/users.service";
import { adminRateLimit } from "@worker/middleware/admin-rate-limit";
import { requireAdmin } from "@worker/middleware/admin";
import { requireUser } from "@worker/middleware/auth";
import { ApiError, notFound } from "@worker/lib/errors";
import { parseBody } from "@worker/lib/validate";
import type { AppEnv } from "@worker/types";

/**
 * Admin console API (Admin Console PRD §8). Mounted only on the admin host, and
 * every route sits behind `requireUser → requireAdmin`. Routes stay thin: they
 * parse, call a service, and shape the envelope.
 */
export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", requireUser, requireAdmin, adminRateLimit);

const isTrue = (value: string | undefined) => value === "1" || value === "true";

function pageMeta(count: number, nextCursor: string | null) {
  return { count, nextCursor };
}

adminRoutes.get("/overview", async (c) => {
  const db = createDb(c.env.DB);
  return c.json({ data: await getOverview(c.env, db) });
});

adminRoutes.get("/cleanup-runs", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listCleanupRuns(db, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

/** Release history for the console changelog. */
adminRoutes.get("/deployments", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listDeployments(db, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

adminRoutes.get("/system-info", (c) => c.json({ data: getSystemInfo(c.env) }));

/** ---------------------------------------------------------------- Users */

adminRoutes.get("/users", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listUsers(db, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
    q: c.req.query("q"),
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

adminRoutes.get("/users/:userId", async (c) => {
  const db = createDb(c.env.DB);
  return c.json({ data: await getUserDetail(db, c.req.param("userId")) });
});

adminRoutes.post("/users/:userId/ban", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(banUserSchema, await c.req.json().catch(() => ({})));
  const targetUserId = c.req.param("userId");

  await banUser(c.env, db, c.req.raw.headers, c.get("user").id, targetUserId, input);
  return c.json({ data: { id: targetUserId, banned: true } });
});

adminRoutes.post("/users/:userId/unban", async (c) => {
  const db = createDb(c.env.DB);
  const targetUserId = c.req.param("userId");
  await unbanUser(c.env, db, c.req.raw.headers, c.get("user").id, targetUserId);
  return c.json({ data: { id: targetUserId, banned: false } });
});

adminRoutes.post("/users/:userId/revoke-sessions", async (c) => {
  const db = createDb(c.env.DB);
  const targetUserId = c.req.param("userId");
  await revokeUserSessions(c.env, db, c.req.raw.headers, c.get("user").id, targetUserId);
  return c.json({ data: { id: targetUserId, revoked: true } });
});

adminRoutes.post("/users/:userId/reset-password", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(resetPasswordSchema, await c.req.json());
  const targetUserId = c.req.param("userId");

  await resetUserPassword(
    c.env,
    db,
    c.req.raw.headers,
    c.get("user").id,
    targetUserId,
    input.newPassword,
  );
  return c.json({ data: { id: targetUserId, reset: true } });
});

/** -------------------------------------------------------------- Content */

adminRoutes.get("/albums", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listAdminAlbums(c.env, db, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
    userId: c.req.query("userId"),
    q: c.req.query("q"),
    includeDeleted: isTrue(c.req.query("includeDeleted")),
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

adminRoutes.get("/moments", async (c) => {
  const albumId = c.req.query("albumId");
  if (!albumId) throw new ApiError(400, "VALIDATION_ERROR", "缺少 albumId。");

  const db = createDb(c.env.DB);
  const page = await listAdminMoments(db, {
    albumId,
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
    includeDeleted: isTrue(c.req.query("includeDeleted")),
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

adminRoutes.get("/assets", async (c) => {
  const momentId = c.req.query("momentId");
  if (!momentId) throw new ApiError(400, "VALIDATION_ERROR", "缺少 momentId。");

  const db = createDb(c.env.DB);
  const page = await listAdminAssets(c.env, db, {
    momentId,
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
    includeDeleted: isTrue(c.req.query("includeDeleted")),
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

adminRoutes.post("/assets/access-urls", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(accessUrlsSchema, await c.req.json());
  return c.json({
    data: await createAdminAccessUrls(c.env, db, input.assetIds, input.variant),
  });
});

adminRoutes.delete("/albums/:albumId", async (c) => {
  const db = createDb(c.env.DB);
  const albumId = c.req.param("albumId");
  await deleteAdminAlbum(db, c.get("user").id, albumId);
  return c.json({ data: { id: albumId, deleted: true } });
});

adminRoutes.delete("/moments/:momentId", async (c) => {
  const db = createDb(c.env.DB);
  const momentId = c.req.param("momentId");
  await deleteAdminMoment(db, c.get("user").id, momentId);
  return c.json({ data: { id: momentId, deleted: true } });
});

adminRoutes.delete("/assets/:assetId", async (c) => {
  const db = createDb(c.env.DB);
  const assetId = c.req.param("assetId");
  await deleteAdminAsset(db, c.get("user").id, assetId);
  return c.json({ data: { id: assetId, deleted: true } });
});

adminRoutes.post("/albums/:albumId/restore", async (c) => {
  const db = createDb(c.env.DB);
  const albumId = c.req.param("albumId");
  await restoreAdminAlbum(db, c.get("user").id, albumId);
  return c.json({ data: { id: albumId, restored: true } });
});

adminRoutes.post("/moments/:momentId/restore", async (c) => {
  const db = createDb(c.env.DB);
  const momentId = c.req.param("momentId");
  await restoreAdminMoment(db, c.get("user").id, momentId);
  return c.json({ data: { id: momentId, restored: true } });
});

adminRoutes.post("/assets/:assetId/restore", async (c) => {
  const db = createDb(c.env.DB);
  const assetId = c.req.param("assetId");
  await restoreAdminAsset(db, c.get("user").id, assetId);
  return c.json({ data: { id: assetId, restored: true } });
});

/** ------------------------------------------------------- Queue / storage */

adminRoutes.get("/deletion-jobs", async (c) => {
  const statusRaw = c.req.query("status");
  const status = statusRaw ? deletionJobStatusSchema.safeParse(statusRaw) : null;
  if (status && !status.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "状态筛选不合法。");
  }

  const db = createDb(c.env.DB);
  const page = await listDeletionJobs(db, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
    status: status?.success ? status.data : undefined,
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

adminRoutes.post("/deletion-jobs/:jobId/retry", async (c) => {
  const db = createDb(c.env.DB);
  const jobId = c.req.param("jobId");
  await retryDeletionJob(db, c.get("user").id, jobId);
  return c.json({ data: { id: jobId, status: "pending" } });
});

adminRoutes.post("/storage/reconcile", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(reconcileSchema, await c.req.json().catch(() => ({})));
  return c.json({ data: await reconcileStorage(c.env, db, input) });
});

adminRoutes.post("/storage/missing-refs", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(missingRefsSchema, await c.req.json().catch(() => ({})));
  return c.json({ data: await findMissingRefs(c.env, db, input) });
});

adminRoutes.post("/storage/orphans/enqueue", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(enqueueOrphansSchema, await c.req.json());
  return c.json({ data: await enqueueOrphans(c.env, db, c.get("user").id, input.keys) });
});

/** ---------------------------------------------------------------- Audit */

adminRoutes.get("/audit-logs", async (c) => {
  const parsed = auditQuerySchema.safeParse({
    action: c.req.query("action") || undefined,
    targetType: c.req.query("targetType") || undefined,
    from: c.req.query("from") ? Number(c.req.query("from")) : undefined,
    to: c.req.query("to") ? Number(c.req.query("to")) : undefined,
  });
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "筛选条件不合法。");

  const db = createDb(c.env.DB);
  const page = await listAuditLogs(db, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
    action: parsed.data.action,
    targetType: parsed.data.targetType,
    from: parsed.data.from,
    to: parsed.data.to,
  });
  return c.json({
    data: page.items,
    meta: pageMeta(page.items.length, page.nextCursor),
  });
});

adminRoutes.all("*", () => {
  throw notFound();
});
