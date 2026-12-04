import { and, eq } from "drizzle-orm";

import { account } from "@db/auth-schema";
import type { Database } from "@db/client";
import { createAuth } from "@worker/auth/auth";
import { ApiError } from "@worker/lib/errors";
import type { Env } from "@worker/types";

/**
 * Password credential management (Sign PRD §5.5).
 *
 * Better Auth exposes `changePassword` over HTTP but keeps `setPassword`
 * server-only, so the first-password case has to be proxied from here.
 * `changePassword` also refuses accounts without a credential row, which is
 * exactly the state every OTP-registered user starts in.
 */

export async function hasPassword(db: Database, userId: string): Promise<boolean> {
  const row = await db
    .select({ password: account.password })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .get();

  return Boolean(row?.password);
}

export async function setPassword(env: Env, headers: Headers, newPassword: string) {
  const auth = createAuth(env);
  try {
    await auth.api.setPassword({ body: { newPassword }, headers });
  } catch (error) {
    throw translate(error, "密码没能设置成功，请再试一次。");
  }
}

export async function changePassword(
  env: Env,
  headers: Headers,
  input: { currentPassword: string; newPassword: string; revokeOtherSessions?: boolean },
) {
  const auth = createAuth(env);
  try {
    await auth.api.changePassword({
      body: {
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
        revokeOtherSessions: input.revokeOtherSessions ?? false,
      },
      headers,
    });
  } catch (error) {
    throw translate(error, "密码没能修改成功，请再试一次。");
  }
}

/** Maps Better Auth failures onto the error codes in Technical-Spec §9. */
function translate(error: unknown, fallback: string): ApiError {
  const code = (error as { body?: { code?: string } })?.body?.code;

  switch (code) {
    case "INVALID_PASSWORD":
      return new ApiError(400, "VALIDATION_ERROR", "当前密码不正确。");
    case "PASSWORD_ALREADY_SET":
      return new ApiError(409, "CONFLICT", "该账号已设置密码，请使用修改密码。");
    case "CREDENTIAL_ACCOUNT_NOT_FOUND":
      return new ApiError(422, "INVALID_STATE", "该账号还没有密码，请先设置密码。");
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
      return new ApiError(400, "VALIDATION_ERROR", "密码长度不符合要求。");
    case "UNAUTHORIZED":
      return new ApiError(401, "UNAUTHENTICATED", "请先登录。");
    default:
      return new ApiError(500, "INTERNAL_ERROR", fallback);
  }
}
