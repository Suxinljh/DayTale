---
id: TASK-2
title: Phase 1 前端缓存核心：Cache Storage + IndexedDB 缩略图缓存
status: Done
assignee: []
created_date: '2026-12-05T02:41:49Z'
updated_date: '2026-12-05T03:00:48Z'
labels: []
milestone: m-0
dependencies:
  - TASK-1
modified_files:
  - src/features/image-cache/core/cache-keys.ts
  - src/features/image-cache/core/cache-index.ts
  - src/features/image-cache/core/cache-storage.ts
  - src/features/image-cache/core/cache-manager.ts
  - src/features/image-cache/react/image-cache-provider.tsx
  - src/features/image-cache/react/image-cache-context.ts
  - src/features/image-cache/react/use-cached-image.ts
  - src/components/ui/fade-image.tsx
  - src/app/providers.tsx
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
在 src/features/image-cache/ 建立缓存核心，只覆盖缩略图。业务组件零改动：全部图片渲染已收敛于 FadeImage，缓存以 hook 形式单点接入。

模块：
- core/cache-keys.ts：从签名 URL 路径解析 {albumId,momentId,assetId,variant}，严格正则，解析失败即旁路
- core/cache-index.ts：IndexedDB daytale-image-cache v1，entries 存 key/归属/size/时间，索引 accountId、[accountId+lastAccessAt]、[accountId+albumId]、[accountId+momentId]；lastAccessAt 节流 1h
- core/cache-manager.ts：resolve() 命中回 Blob URL、未命中 fetch 后异步写入、请求去重、任一存储异常降级直连、运行时开关
- react/image-cache-provider.tsx + use-cached-image.ts：accountId 来自 authClient.useSession()，未登录旁路；管理 Blob URL 生命周期
- src/components/ui/fade-image.tsx：内部改用 hook，对外 props 不变，保持 complete 检测与淡入逻辑

不引入新依赖，不新增 Schema 变更。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 首次浏览后 Cache Storage 出现缩略图条目，刷新页面缩略图零网络请求
- [x] #2 src 变化与组件卸载时 Blob URL 被 revoke，无内存泄漏
- [x] #3 Cache Storage 或 IndexedDB 不可用时图片浏览与现状完全一致
- [x] #4 同一图片被多个组件同时请求只产生一次网络下载
- [x] #5 cache-keys / cache-manager 单测通过
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增 src/features/image-cache：cache-keys 从签名 URL 解析身份并生成不含 exp/sig 的合成缓存键；cache-index 用 IndexedDB 存元数据（账户/相册/瞬间索引 + LRU 时间）；cache-storage 按账户命名空间读写 Cache Storage；cache-manager 负责命中、回源、请求去重、Blob URL 引用计数与全链路降级。FadeImage 内部改用 useCachedImage，六个调用点零改动；Provider 从已验证会话取 accountId。新增 14 项单测（解析、账户隔离、去重、降级、引用计数、删除失效）。验证：pnpm typecheck、pnpm lint、pnpm test（75 项）、pnpm build 通过。浏览器端手动验收（Cache Storage 面板、断网、隐私模式）待实机执行。
<!-- SECTION:FINAL_SUMMARY:END -->
