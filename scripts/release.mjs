#!/usr/bin/env node
/**
 * Release: bump `package.json` → build → `wrangler deploy` → record the release.
 *
 * One deploy is one version and one changelog entry. The patch segment increments
 * by one on every deploy; minor and major are bumped by hand when a feature batch
 * or a breaking generation ships (see the Admin Console PRD §5.8).
 * The entry carries the commit messages that shipped with it: everything after
 * the previous release's HEAD sha, read from git.
 *
 * The version has to be bumped before the build, because the bundle embeds it.
 * If the build or the upload fails, `package.json` is restored so no version is
 * burned by a release that never reached production.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = path.join(root, "package.json");
const DB_NAME = "daytale-db";

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

/**
 * Only the patch segment moves automatically. Bumping minor/major is a product
 * decision (a named feature batch / a breaking change), so it stays manual:
 * edit `package.json` and deploy.
 */
function bumpVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) fail(`package.json 的版本号必须形如 x.y.z，当前是 ${version}`);

  const [, major, minor, patch] = match;
  return `${major}.${minor}.${Number(patch) + 1}`;
}

function run(command, args, { capture = false, quiet = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });

  if (capture && !quiet && result.stdout) process.stdout.write(result.stdout);
  if (capture && !quiet && result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    return { ok: false, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
  }
  return { ok: true, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/** Wrangler prints warnings before the JSON payload; start at the first bracket. */
function parseWranglerJson(output) {
  const start = output.search(/[[{]/);
  if (start === -1) return null;
  try {
    return JSON.parse(output.slice(start));
  } catch {
    return null;
  }
}

function readLastHeadSha() {
  const result = run(
    "npx",
    [
      "wrangler",
      "d1",
      "execute",
      DB_NAME,
      "--remote",
      "--json",
      "--command",
      "SELECT head_sha FROM deployments ORDER BY deployed_at DESC LIMIT 1",
    ],
    { capture: true, quiet: true },
  );
  if (!result.ok) return null;

  const payload = parseWranglerJson(result.output);
  const rows = Array.isArray(payload) ? payload[0]?.results : payload?.results;
  return rows?.[0]?.head_sha ?? null;
}

function readCommits(lastSha) {
  const range = lastSha ? `${lastSha}..HEAD` : "-20";
  const result = spawnSync(
    "git",
    ["log", range, "--no-merges", "--pretty=format:%H%x1f%h%x1f%s%x1f%an%x1f%cI"],
    { cwd: root, encoding: "utf8" },
  );
  if (result.status !== 0) return [];

  return result.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, shortSha, subject, author, committedAt] = line.split("\x1f");
      const type = /^([a-z]+)(?:\([^)]*\))?!?:/.exec(subject)?.[1] ?? null;
      return { sha, shortSha, subject, type, author, committedAt };
    });
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

const originalPkg = readFileSync(pkgPath, "utf8");
const pkg = JSON.parse(originalPkg);
const version = bumpVersion(pkg.version);

// The two client projects carry the same number as the SPA — one release is one
// version everywhere (`scripts/version-sync.mjs`). Snapshotted here so a failed
// deploy leaves nothing bumped behind it.
const clientFiles = [
  "ios/DayTale.xcodeproj/project.pbxproj",
  "android/app/build.gradle.kts",
].map((file) => ({ file, path: path.join(root, file), text: readFileSync(path.join(root, file), "utf8") }));

console.log(`\n▸ 版本 ${pkg.version} → ${version}`);
pkg.version = version;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

console.log("\n▸ 同步客户端版本号");
if (!run("node", ["scripts/version-sync.mjs"], { capture: true }).ok) {
  restoreVersion();
  fail("客户端版本号同步失败，未部署。");
}

function restoreVersion() {
  writeFileSync(pkgPath, originalPkg);
  for (const file of clientFiles) writeFileSync(file.path, file.text);
  console.error(`   package.json 与两个客户端已还原为 ${JSON.parse(originalPkg).version}`);
}

console.log("\n▸ 构建");
if (!run("npm", ["run", "build"]).ok) {
  restoreVersion();
  fail("构建失败，未部署。");
}

console.log("\n▸ 部署");
const deploy = run("npx", ["wrangler", "deploy"], { capture: true });
if (!deploy.ok) {
  restoreVersion();
  fail("部署失败，未记录版本。");
}

const workerVersionId = /Current Version ID:\s*(\S+)/.exec(deploy.output)?.[1] ?? null;

console.log("\n▸ 记录发布");
const lastSha = readLastHeadSha();
const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
const headSha = head.status === 0 ? head.stdout.trim() : null;
const commits = readCommits(lastSha);

const sql = [
  "INSERT INTO deployments (id, version, worker_version_id, deployed_at, head_sha, commits)",
  `VALUES (${sqlString(randomUUID())}, ${sqlString(version)}, ${
    workerVersionId ? sqlString(workerVersionId) : "NULL"
  }, ${Date.now()}, ${headSha ? sqlString(headSha) : "NULL"}, ${sqlString(
    JSON.stringify(commits),
  )})`,
].join(" ");

const record = run(
  "npx",
  ["wrangler", "d1", "execute", DB_NAME, "--remote", "--json", "--command", sql],
  { capture: true, quiet: true },
);

if (!record.ok) {
  console.error("\n⚠ 部署已完成，但发布记录写入失败。可手动补一条 deployments。");
  console.error(`   版本：${version}，Worker Version ID：${workerVersionId ?? "未知"}`);
  process.exit(1);
}

console.log(
  `\n✔ 已发布 ${version}（${commits.length} 条提交${lastSha ? "" : "，首次发布取最近 20 条"}）`,
);
console.log(`   Worker Version ID：${workerVersionId ?? "未知"}`);
console.log("   记得提交改动：package.json、iOS 工程与 Android 的版本号已经一起 bump。\n");
