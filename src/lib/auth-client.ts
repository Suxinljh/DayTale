import { createAuthClient } from "better-auth/react";

/** Same-origin client: Better Auth mounts under `/api/auth/*` on the Worker. */
export const authClient = createAuthClient();
