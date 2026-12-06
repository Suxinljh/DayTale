#!/bin/bash
# HEIC → JPEG 保真回归：生成固定夹具（含 GPS / Orientation 6 / Display P3 /
# DateTimeOriginal），跑 ImageNormalizer，逐字段断言（V2.0 iOS PRD §12.1）。
# 只依赖 macOS 自带的 ImageIO 与 sips，不需要模拟器或 XCTest。
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

swiftc -O "$here/make-fixture.swift" -o "$work/make-fixture"
"$work/make-fixture" "$work"
sips -s format heic "$work/fixture.jpg" --out "$work/fixture.heic" >/dev/null

swiftc -O \
  "$here/../../DayTale/Core/Import/ImageNormalizer.swift" \
  "$here/main.swift" \
  -o "$work/check"

"$work/check" "$work/fixture.heic"
