import { and, desc, eq, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";

import { createDb } from "@db/client";
import { appReleases } from "@db/schema";
import { apkFileName } from "@worker/lib/apk-name";
import { parseByteRange } from "@worker/lib/byte-range";
import { notFound } from "@worker/lib/errors";
import type { AppEnv } from "@worker/types";

/**
 * The side-load update channel (Android only, for now).
 *
 * Both routes are public on purpose: an app that is too old to be told about a
 * new build is an app that can never be updated. They expose a version number
 * and a package the whole world may install — nothing per-user, nothing signed.
 * R2 stays private; the APK is streamed through this Worker.
 */
export const releaseRoutes = new Hono<AppEnv>();

/** `GET /app/latest` — the newest published build, or `null` for none. */
releaseRoutes.get("/latest", async (c) => {
  const platform = c.req.query("platform") ?? "android";
  const channel = c.req.query("channel") ?? "stable";
  const db = createDb(c.env.DB);

  const [row] = await db
    .select()
    .from(appReleases)
    .where(
      and(
        eq(appReleases.platform, platform),
        eq(appReleases.channel, channel),
        isNull(appReleases.revokedAt),
        lte(appReleases.publishedAt, Date.now()),
      ),
    )
    .orderBy(desc(appReleases.versionCode))
    .limit(1);

  if (!row) return c.json({ data: null });

  return c.json({
    data: {
      versionCode: row.versionCode,
      versionName: row.versionName,
      notes: row.notes,
      size: row.size,
      sha256: row.sha256,
      // The name the client saves the download under, so the file the installer
      // opens is the same file the browser would have downloaded.
      fileName: apkFileName(row.versionName),
      // Versioned path: the URL for one build never points at another, so the
      // client may cache it and a resumed range request can't straddle two APKs.
      url: `${c.env.APP_BASE_URL.replace(/\/$/, "")}/app/download/${row.versionCode}`,
      publishedAt: row.publishedAt,
    },
  });
});

/**
 * `GET /app/download/:versionCode` — the APK bytes, with the version code in the
 * path rather than an R2 key. The client never gets to name an object: only
 * rows already published can be downloaded.
 *
 * Range requests are forwarded to R2 so a 27 MB download resumes instead of
 * restarting on a dropped connection.
 */
releaseRoutes.get("/download/:versionCode", async (c) => {
  const versionCode = Number(c.req.param("versionCode"));
  if (!Number.isInteger(versionCode)) throw notFound("安装包不存在。");

  const db = createDb(c.env.DB);
  const [row] = await db
    .select()
    .from(appReleases)
    .where(
      and(
        eq(appReleases.platform, "android"),
        eq(appReleases.versionCode, versionCode),
        isNull(appReleases.revokedAt),
      ),
    )
    .limit(1);

  if (!row) throw notFound("安装包不存在。");

  const requested = parseByteRange(c.req.header("range"), row.size);
  const object = await c.env.ALBUM_ASSETS.get(
    row.objectKey,
    requested
      ? { range: { offset: requested.offset, length: requested.length } }
      : undefined,
  );

  if (!object) throw notFound("安装包不存在。");

  const headers = new Headers();
  headers.set("Content-Type", "application/vnd.android.package-archive");
  headers.set("ETag", object.httpEtag);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  // The client hashes the bytes it received anyway; this lets a mirror or a
  // download manager check the whole file without reading our JSON first.
  headers.set("X-Content-SHA256", row.sha256);
  // A 27 MB APK opened inline in a browser tab is a broken page; save it under
  // the product name and version instead of the `/download/20020` path tail.
  headers.set(
    "Content-Disposition",
    `attachment; filename="${apkFileName(row.versionName)}"`,
  );

  if (requested) {
    headers.set(
      "Content-Range",
      `bytes ${requested.offset}-${requested.end}/${row.size}`,
    );
    headers.set("Content-Length", String(requested.length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set("Content-Length", String(row.size));
  return new Response(object.body, { status: 200, headers });
});
