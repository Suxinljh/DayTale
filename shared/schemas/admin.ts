import { z } from "zod";

/**
 * Admin console request bodies (Admin Console PRD §8).
 * Shared by the Worker (validation) and the console client (form types).
 */

export const banUserSchema = z.object({
  /** Shown to the account owner and stored on `user.banReason`. */
  reason: z.string().trim().max(200).optional(),
  /** Optional temporary ban; 0/absent means permanent. */
  expiresInDays: z.number().int().min(1).max(3650).optional(),
});

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

export const deletionJobStatusSchema = z.enum([
  "pending",
  "processing",
  "failed",
  "done",
]);

export const reconcileSchema = z.object({
  /** R2 list cursor from the previous page. */
  cursor: z.string().max(1024).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

export const missingRefsSchema = z.object({
  /** Keyset cursor: last asset id of the previous page. */
  cursor: z.string().max(64).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export const enqueueOrphansSchema = z.object({
  /** R2 keys selected in the reconcile report. */
  keys: z.array(z.string().min(1).max(512)).min(1).max(100),
});

export const auditQuerySchema = z.object({
  action: z.string().trim().max(64).optional(),
  targetType: z
    .enum(["user", "album", "moment", "asset", "deletion_job", "storage"])
    .optional(),
  from: z.number().int().optional(),
  to: z.number().int().optional(),
});

export type BanUserInput = z.infer<typeof banUserSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ReconcileInput = z.infer<typeof reconcileSchema>;
export type MissingRefsInput = z.infer<typeof missingRefsSchema>;
export type EnqueueOrphansInput = z.infer<typeof enqueueOrphansSchema>;
export type AuditQueryInput = z.infer<typeof auditQuerySchema>;
