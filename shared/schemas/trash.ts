import { z } from "zod";

/** The three kinds of deletion root a user can see in the trash. */
export const trashRootTypeSchema = z.enum(["album", "moment", "asset"]);

export type TrashRootType = z.infer<typeof trashRootTypeSchema>;

export const trashRootParamsSchema = z.object({
  type: trashRootTypeSchema,
  id: z.string().min(1).max(64),
});

export type TrashRootParams = z.infer<typeof trashRootParamsSchema>;

export const DEFAULT_TRASH_RETENTION_DAYS = 7;

/**
 * When a trashed root becomes eligible for automatic purge. Shared by the
 * worker (expiry cron) and the client (countdown label) so both agree.
 */
export function trashExpiresAt(deletedAt: number, retentionDays: number): number {
  return deletedAt + retentionDays * 24 * 60 * 60 * 1000;
}
