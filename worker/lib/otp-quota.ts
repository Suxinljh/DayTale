import { eq } from "drizzle-orm";

import type { Database } from "@db/client";
import { otpSendQuota } from "@db/schema";
import { ApiError } from "@worker/lib/errors";

/**
 * Per-mailbox send quotas (Sign PRD §7.2).
 *
 * Better Auth's limiter keys on IP and allows one window per path, so the
 * 15-minute and 24-hour per-email caps live here instead. They need their own
 * table: the auth limiter deletes `rate_limit` rows older than its longest
 * window (60s), which is shorter than the gap between two allowed sends.
 */
const WINDOWS = [
  { name: "15m", seconds: 15 * 60, max: 3 },
  { name: "24h", seconds: 24 * 60 * 60, max: 10 },
] as const;

async function bump(db: Database, key: string, windowSeconds: number, max: number) {
  const now = Date.now();
  const row = await db.select().from(otpSendQuota).where(eq(otpSendQuota.key, key)).get();

  if (!row || now - row.windowStart >= windowSeconds * 1000) {
    await db
      .insert(otpSendQuota)
      .values({ key, count: 1, windowStart: now })
      .onConflictDoUpdate({
        target: otpSendQuota.key,
        set: { count: 1, windowStart: now },
      });
    return true;
  }

  if (row.count >= max) return false;

  await db
    .update(otpSendQuota)
    .set({ count: row.count + 1 })
    .where(eq(otpSendQuota.key, key));
  return true;
}

/** Throws 429 when this mailbox has exhausted either window. */
export async function enforceSendQuota(db: Database, email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();

  for (const window of WINDOWS) {
    const allowed = await bump(
      db,
      `otp-send:${window.name}:${normalized}`,
      window.seconds,
      window.max,
    );

    if (!allowed) {
      throw new ApiError(429, "RATE_LIMITED", "验证码发送过于频繁，请稍后再试。");
    }
  }
}
