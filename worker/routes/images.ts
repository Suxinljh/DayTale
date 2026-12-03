import type { Handler } from "hono";

import { ApiError, notFound } from "@worker/lib/errors";
import { verifyImageSignature } from "@worker/storage/image-url";
import type { AppEnv } from "@worker/types";

/** `/img/albums/{albumId}/moments/{momentId}/thumbnails/{assetId}.webp` */
function objectKeyFromPath(pathname: string): string | null {
  const withoutPrefix = pathname.replace(/^\/img\//, "");
  if (!withoutPrefix || withoutPrefix === pathname) return null;

  try {
    return withoutPrefix
      .split("/")
      .map((segment) => decodeURIComponent(segment))
      .join("/");
  } catch {
    return null;
  }
}

/**
 * Image gateway: validates the signed URL, then streams the private R2 object
 * from our own hostname. No public bucket, no permanent URL.
 */
export const imageHandler: Handler<AppEnv> = async (c) => {
  const objectKey = objectKeyFromPath(c.req.path);
  if (!objectKey) throw notFound("Image not found.");

  const valid = await verifyImageSignature(
    c.env,
    objectKey,
    c.req.query("exp"),
    c.req.query("sig"),
  );

  if (!valid) {
    throw new ApiError(403, "FORBIDDEN", "This image link is invalid or has expired.");
  }

  const object = await c.env.ALBUM_ASSETS.get(objectKey);
  if (!object) throw notFound("Image not found.");

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "private, max-age=300");
  headers.set("x-content-type-options", "nosniff");
  headers.set("content-security-policy", "default-src 'none'; sandbox");

  return new Response(object.body, { headers });
};
