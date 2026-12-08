#!/usr/bin/env node
/**
 * One version for every client.
 *
 * `package.json` is the single source: the Worker, the SPA, the iOS app and the
 * Android app all show the same MAJOR.MINOR.PATCH. `scripts/release.mjs` bumps
 * the patch on every deploy, so a release is one number everywhere.
 *
 * The build numbers the stores require are derived, never tracked by hand:
 * `MAJOR * 10000 + MINOR * 100 + PATCH` (2.0.0 → 20000). It only grows while the
 * semver grows, which is the whole contract `CFBundleVersion` and `versionCode`
 * ask for. PATCH must stay below 100 so a patch bump can never overtake a minor
 * one.
 *
 * `--check` reports drift and exits non-zero instead of writing, for the case
 * where a build should fail rather than silently disagree with the rest.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const TARGETS = [
  {
    file: "ios/DayTale.xcodeproj/project.pbxproj",
    // Both the app and the test target: a test bundle with a different version
    // is a sign the two drifted, not a feature.
    apply: (text, { version, build }) =>
      text
        .replace(/MARKETING_VERSION = [0-9.]+;/g, `MARKETING_VERSION = ${version};`)
        .replace(/CURRENT_PROJECT_VERSION = \d+;/g, `CURRENT_PROJECT_VERSION = ${build};`),
  },
  {
    file: "android/app/build.gradle.kts",
    apply: (text, { version, build }) =>
      text
        .replace(/versionCode = \d+/, `versionCode = ${build}`)
        .replace(/versionName = "[^"]*"/, `versionName = "${version}"`),
  },
];

function readVersion() {
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version);
  if (!match) {
    console.error(`✖ package.json 的版本号必须形如 x.y.z，当前是 ${pkg.version}`);
    process.exit(1);
  }
  const [, major, minor, patch] = match.map(Number);
  if (patch > 99) {
    console.error(
      `✖ patch 段是 ${patch}，超过 99 会让构建号追上下一个 minor。手动把 minor +1、patch 归零。`,
    );
    process.exit(1);
  }
  return { version: `${major}.${minor}.${patch}`, build: major * 10000 + minor * 100 + patch };
}

/** @returns {{file: string, changed: boolean}[]} */
export function syncVersions({ check = false } = {}) {
  const target = readVersion();
  const results = [];

  for (const item of TARGETS) {
    const file = path.join(root, item.file);
    const before = readFileSync(file, "utf8");
    const after = item.apply(before, target);
    const changed = after !== before;
    if (changed && !check) writeFileSync(file, after);
    results.push({ file: item.file, changed });
  }
  return results;
}

// Only run as a command; `release.mjs` imports the function instead.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const { version, build } = readVersion();
  const results = syncVersions({ check });
  const drifted = results.filter((result) => result.changed);

  if (check) {
    if (drifted.length > 0) {
      console.error(`✖ 客户端版本号与 package.json 不一致（应为 ${version} / ${build}）：`);
      for (const item of drifted) console.error(`   ${item.file}`);
      console.error("   运行 `pnpm version:sync` 对齐。");
      process.exit(1);
    }
    console.log(`✔ 三个客户端都是 ${version}（构建号 ${build}）`);
  } else if (drifted.length === 0) {
    console.log(`✔ 已经是 ${version}（构建号 ${build}），无需改动`);
  } else {
    console.log(`✔ 已对齐到 ${version}（构建号 ${build}）`);
    for (const item of drifted) console.log(`   ${item.file}`);
  }
}
