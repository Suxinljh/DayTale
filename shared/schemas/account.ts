import { z } from "zod";

/**
 * Account deletion (V2.0 iOS PRD §6.4).
 *
 * The phrase has to be typed exactly, so a stray tap cannot destroy an account,
 * and the password is the only accepted proof of identity — email codes are
 * deliberately not accepted here.
 */
export const ACCOUNT_DELETION_CONFIRMATION = "注销账号";

export const requestAccountDeletionSchema = z.object({
  confirmation: z.literal(ACCOUNT_DELETION_CONFIRMATION),
  password: z.string().min(1).max(128),
});

export type RequestAccountDeletionInput = z.infer<typeof requestAccountDeletionSchema>;

export interface AccountDeletionState {
  requestedAt: number;
  status: "pending" | "cleaning" | "done";
}
