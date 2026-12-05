import type { MiddlewareHandler } from "hono";

import { createAuth } from "@worker/auth/auth";
import { ApiError } from "@worker/lib/errors";
import type { AppEnv } from "@worker/types";

/**
 * Resolves the Better Auth session for every business API call.
 * The user id always comes from the verified session — never from the body.
 */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = createAuth(c.env);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });

  if (!session?.user) {
    throw new ApiError(401, "UNAUTHENTICATED", "请先登录。");
  }

  c.set("user", {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? null,
    // Present only because the admin plugin declares it on `user`.
    role: (session.user as { role?: string | null }).role ?? null,
  });

  await next();
};
