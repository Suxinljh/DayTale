#!/usr/bin/env node
/**
 * Publish a built Android APK to the side-load update channel.
 *
 *   node scripts/publish-android.mjs "本次更新说明"
 *   node scripts/publish-android.mjs --channel beta "本次更新说明"
 *
 * What it does, in order:
 *   1. reads `versionCode` / `versionName` from `android/app/build.gradle.kts`;
 *   2. hashes and uploads `app-release.apk` to R2 under a versioned key;
 *   3. upserts one row into `app_releases`, which is all `/app/latest` reads.
 *
 * Idempotent per version code: re-running after a failed upload replaces both
 * the object and the row, so a half-published build never becomes visible.
 *
 * The APK is not verified here — `apksigner verify` is a build-time check, and
 * the app checks the SHA-256 before installing.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APK = path.join(root, "android/app/build/outputs/apk/release/app-release.apk");
const GRADLE = path.join(root, "android/app/build.gradle.kts");
const BUCKET = "daytale-img";
const DB_NAME = "daytale-db";

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) fail(`${command} ${args[0]} 失败（退出码 ${result.status}）`);
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

const gradle = readFileSync(GRADLE, "utf8");
const versionCode = Number(/versionCode\s*=\s*(\d+)/.exec(gradle)?.[1]);
const versionName = /versionName\s*=\s*"([^"]+)"/.exec(gradle)?.[1];
if (!Number.isInteger(versionCode) || !versionName) {
  fail("读不到 android/app/build.gradle.kts 里的 versionCode / versionName");
}

if (!existsSync(APK)) {
  fail(
    `找不到 ${path.relative(root, APK)}，先跑 cd android && ./gradlew :app:assembleRelease`,
  );
}

const bytes = readFileSync(APK);
const sha256 = createHash("sha256").update(bytes).digest("hex");
const size = statSync(APK).size;
// A build reaches `/app/latest` only through its own channel, so a beta can be
// installed by hand without ever being offered to a stable install.
const argv = process.argv.slice(2);
let channel = "stable";
const notesParts = [];
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === "--channel") {
    channel = argv[(i += 1)] ?? "stable";
    continue;
  }
  notesParts.push(argv[i]);
}
const notes = notesParts.join(" ").trim() || null;
if (!/^[a-z]+$/.test(channel)) fail(`--channel 只接受小写字母，收到 ${channel}`);

// Channel is part of the id: the same version code may exist on several
// channels, and a beta row must never be overwritten by a later stable publish.
const releaseId = `android-${channel}-${versionCode}`;
const objectKey = `app/android/daytale-${versionCode}.apk`;
const now = Date.now();

console.log(
  `\n→ DayTale ${versionName} (${versionCode}) · ${channel}  ${(size / 1024 / 1024).toFixed(1)} MB`,
);
console.log(`  sha256 ${sha256}`);

console.log(`\n→ 上传 APK 到 R2: ${objectKey}`);
run("pnpm", [
  "exec",
  "wrangler",
  "r2",
  "object",
  "put",
  `${BUCKET}/${objectKey}`,
  `--file=${APK}`,
  "--content-type=application/vnd.android.package-archive",
  // Wrangler 4 writes to the local R2 simulator unless told otherwise — which
  // would "publish" a build that no deployed Worker can ever read.
  "--remote",
]);

const sql = `
insert into app_releases
  (id, platform, channel, version_code, version_name, object_key, size, sha256, notes, published_at, created_at)
values
  ('${releaseId}', 'android', '${channel}', ${versionCode}, '${versionName}',
   '${objectKey}', ${size}, '${sha256}', ${notes === null ? "null" : `'${notes.replace(/'/g, "''")}'`},
   ${now}, ${now})
on conflict(id) do update set
  channel      = excluded.channel,
  version_name = excluded.version_name,
  object_key   = excluded.object_key,
  size         = excluded.size,
  sha256       = excluded.sha256,
  notes        = excluded.notes,
  revoked_at   = null,
  published_at = excluded.published_at;
`.trim();

console.log("\n→ 登记版本");
run("pnpm", ["exec", "wrangler", "d1", "execute", DB_NAME, "--remote", "--command", sql]);

const feed = `https://daytale.luckysuxin.top/app/latest?channel=${channel}`;
console.log(`\n✔ 已发布 ${versionName}（${channel}）：${feed}`);
if (channel === "stable") {
  console.log("  已安装的旧版本下次打开设置 → 检查更新 就能看到它。\n");
} else {
  console.log("  beta 不会出现在 stable 的检查更新里，需要手动装这个包。\n");
}
