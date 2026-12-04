import { eq } from "drizzle-orm";

import type { Database } from "@db/client";
import { otpSendQuota } from "@db/schema";
import { ApiError } from "@worker/lib/errors";
import { numberFromEnv } from "@worker/lib/validate";
import type { Env } from "@worker/types";

/**
 * Per-mailbox send quotas (Sign PRD §7.2).
 *
 * Better Auth's limiter keys on IP and allows one window per path, so the
 * 15-minute and 24-hour per-email caps live here instead. They need their own
 * table: the auth limiter deletes `rate_limit` rows older than its longest
 * window (60s), which is shorter than the gap between two allowed sends.
 *
 * Checking and recording are deliberately separate. The request middleware only
 * *reads* the counters, and they are incremented after a mail actually goes out.
 * Counting on the way in would let anyone burn a victim's quota with requests
 * that Better Auth then rejects, locking the real owner out of their account.
 */
const WINDOWS = [
  { name: "15m", seconds: 15 * 60, max: 3 },
  { name: "24h", seconds: 24 * 60 * 60, max: 10 },
] as const;

/** Service-wide ceiling so rotating mailboxes (or IPs) cannot drain the domain. */
const GLOBAL_WINDOW = { name: "global-1h", seconds: 60 * 60 } as const;
const GLOBAL_MAX_FALLBACK = 100;

function quotaKey(window: { name: string }, email: string): string {
  return `otp-send:${window.name}:${email.trim().toLowerCase()}`;
}

async function readCount(
  db: Database,
  key: string,
  windowSeconds: number,
): Promise<number> {
  const row = await db.select().from(otpSendQuota).where(eq(otpSendQuota.key, key)).get();
  if (!row) return 0;

  return Date.now() - row.windowStart >= windowSeconds * 1000 ? 0 : row.count;
}

async function bump(
  db: Database,
  key: string,
  windowSeconds: number,
  max: number,
): Promise<void> {
  const now = Date.now();
  const count = await readCount(db, key, windowSeconds);

  if (count === 0) {
    await db
      .insert(otpSendQuota)
      .values({ key, count: 1, windowStart: now })
      .onConflictDoUpdate({
        target: otpSendQuota.key,
        set: { count: 1, windowStart: now },
      });
    return;
  }

  if (count >= max) return;

  await db
    .update(otpSendQuota)
    .set({ count: count + 1 })
    .where(eq(otpSendQuota.key, key));
}

/** Throws 429 when this mailbox or the service as a whole is over budget. */
export async function checkSendQuota(
  env: Env,
  db: Database,
  email: string,
): Promise<void> {
  for (const window of WINDOWS) {
    const count = await readCount(db, quotaKey(window, email), window.seconds);
    if (count >= window.max) {
      throw new ApiError(429, "RATE_LIMITED", "验证码发送过于频繁，请稍后再试。");
    }
  }

  const globalCount = await readCount(
    db,
    `otp-send:${GLOBAL_WINDOW.name}`,
    GLOBAL_WINDOW.seconds,
  );
  if (globalCount >= numberFromEnv(env.OTP_SEND_GLOBAL_PER_HOUR, GLOBAL_MAX_FALLBACK)) {
    throw new ApiError(429, "RATE_LIMITED", "验证码发送过于频繁，请稍后再试。");
  }
}

/** Counts one delivered code. Only called after the mail was actually sent. */
export async function recordSend(
  env: Env,
  db: Database,
  email: string,
): Promise<void> {
  for (const window of WINDOWS) {
    await bump(db, quotaKey(window, email), window.seconds, window.max);
  }

  await bump(
    db,
    `otp-send:${GLOBAL_WINDOW.name}`,
    GLOBAL_WINDOW.seconds,
    numberFromEnv(env.OTP_SEND_GLOBAL_PER_HOUR, GLOBAL_MAX_FALLBACK),
  );
}
