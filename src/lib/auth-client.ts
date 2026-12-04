import { createAuthClient } from "better-auth/react";
import { emailOTPClient } from "better-auth/client/plugins";

/** Same-origin client: Better Auth mounts under `/api/auth/*` on the Worker. */
export const authClient = createAuthClient({
  plugins: [emailOTPClient()],
});
