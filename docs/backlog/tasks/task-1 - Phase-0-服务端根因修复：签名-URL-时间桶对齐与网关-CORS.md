---
id: TASK-1
title: Phase 0 服务端根因修复：签名 URL 时间桶对齐与网关 CORS
status: Done
assignee: []
created_date: '2026-12-05T02:41:37Z'
updated_date: '2026-12-05T02:46:15Z'
labels: []
milestone: m-0
dependencies: []
references:
  - docs/prd/V1.0/2026-12-05-DayTale 图片缓存系统实施计划.md
modified_files:
  - worker/storage/image-url.ts
  - worker/routes/images.ts
  - worker/middleware/security-headers.ts
  - worker/storage/image-url.test.ts
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
修复“每次加载都请求 R2”的服务端根因：`buildImageUrl` 的 exp 改为按 5 分钟时间桶向上对齐，桶内同一对象 URL 稳定，浏览器 HTTP 缓存得以命中；图片网关补 CORS 与更长 max-age；应用 CSP 预留图片 Origin。

改动文件：
- worker/storage/image-url.ts：导出 alignExpiry 纯函数并用于 buildImageUrl，验签逻辑不动
- worker/routes/images.ts：cache-control 改 private, max-age=600, immutable；新增 Access-Control-Allow-Origin 与 Vary
- worker/middleware/security-headers.ts：Report-Only CSP 的 connect-src 加入图片 Origin
- worker/storage/image-url.test.ts：桶内稳定、跨桶变化、有效期恒 ≥TTL

本阶段独立可上线，回滚只需还原 buildImageUrl 一处。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 同一对象在同一 5 分钟桶内多次签发得到完全相同的 URL
- [x] #2 实际有效期始终 ≥ 配置的 ACCESS_URL_TTL_SECONDS
- [x] #3 图片网关响应带正确 CORS 头且仅指向 APP_BASE_URL Origin
- [x] #4 pnpm typecheck && pnpm lint && pnpm test 通过，worker 链路改动追加 pnpm build
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
签名 URL 过期时间改为「当前桶结束 + TTL」锚定，桶内同一对象 URL 恒定，同时保证有效期不短于配置 TTL、不超过 TTL+BUCKET。图片网关 cache-control 改 private, max-age=600, immutable 并新增仅限 APP_BASE_URL Origin 的 CORS 与 Vary。Report-Only CSP 的 connect-src 加入图片 Origin。新增 image-url.test.ts 5 项覆盖桶内稳定、跨桶变化、TTL 上下界。验证：pnpm typecheck、pnpm lint、pnpm test（45 项）、pnpm build 全部通过。
<!-- SECTION:FINAL_SUMMARY:END -->
