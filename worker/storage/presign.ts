import { AwsClient } from "aws4fetch";

import { ApiError } from "@worker/lib/errors";
import { encodeObjectKey } from "@worker/storage/object-keys";
import type { Env } from "@worker/types";

/**
 * R2 Workers bindings cannot mint S3 presigned URLs, so we sign them with
 * SigV4 against the R2 S3 endpoint. Credentials never leave the Worker.
 */
export async function createPresignedUrl(
  env: Env,
  method: "GET" | "PUT" | "HEAD" | "DELETE",
  objectKey: string,
  expiresInSeconds: number,
): Promise<{ url: string; expiresAt: number }> {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
    throw new ApiError(
      503,
      "STORAGE_UNAVAILABLE",
      "Photo storage is not configured for this environment.",
    );
  }

  const client = new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });

  const url = new URL(
    `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${encodeObjectKey(objectKey)}`,
  );
  url.searchParams.set("X-Amz-Expires", String(expiresInSeconds));

  const signed = await client.sign(url.toString(), {
    method,
    aws: { signQuery: true },
  });

  return {
    url: signed.url,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  };
}
