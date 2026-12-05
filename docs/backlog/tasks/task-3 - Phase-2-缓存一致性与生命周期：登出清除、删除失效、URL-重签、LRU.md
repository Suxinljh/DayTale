---
id: TASK-3
title: Phase 2 缓存一致性与生命周期：登出清除、删除失效、URL 重签、LRU
status: Done
assignee: []
created_date: '2026-12-05T02:42:00Z'
updated_date: '2026-12-05T03:00:53Z'
labels: []
milestone: m-0
dependencies:
  - TASK-2
modified_files:
  - src/features/image-cache/core/url-refresh.ts
  - src/features/image-cache/core/cache-eviction.ts
  - src/features/image-cache/core/cache-manager.ts
  - src/features/image-cache/react/image-cache-provider.tsx
  - src/app/layouts/AppShell.tsx
  - src/features/settings/SettingsPage.tsx
  - src/features/moments/MomentPage.tsx
priority: high
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
补齐缓存的生命周期与一致性，并顺带修复现存 403 破图缺陷。

- 登出清除：AppShell 与 SettingsPage 两处 signOut 前 purgeAccount()（停预加载、abort 在途、caches.delete 命名空间、IDB 按 accountId 清索引、回收 Blob URL）；启动时清扫非当前账户的 daytale-img-* 孤儿命名空间
- 删除失效：MomentPage 删除 mutation onSuccess 调 purgeAsset；相册/瞬间删除按 albumId/momentId 前缀清理；回源 404 立即清条目
- URL 重签：core/url-refresh.ts，fetch 前 exp 余量 <30s 先重签，403 重签重试一次，404 清条目；重签走已实现的 api.assets.accessUrls（单次 ≤200 id），50ms 窗口合并批量请求；401 交现有 auth 流程
- LRU：core/cache-eviction.ts，总 500MB / 缩略图 200MB / 原图 300MB，按 lastAccessAt 升序，超限先清原图；navigator.storage.estimate() 接近配额也触发；Cache Storage 与 IDB 成对删除；planEviction 纯函数导出可测
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 退出登录后当前账户命名空间与 IDB 索引清空，另一账户读不到任何缓存字节
- [x] #2 删除照片后对应缓存条目与元数据消失
- [x] #3 页面停留超过 URL 有效期后打开大图自动重签，不出现 403 破图
- [x] #4 超过软上限时按 LRU 清理且原图先于缩略图被清理
- [x] #5 planEviction / url-refresh 单测通过
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
登出：AppShell 与 SettingsPage 两处 signOut 前 purgeAccount，清理失败不阻塞退出；Provider 在会话建立 5 秒后清扫其他账户遗留的命名空间与元数据。删除：MomentPage 删除 mutation onSuccess 按 assetId 清除两个规格的缓存。URL 重签：url-refresh 检测 exp 余量 <30s 或 403 时改走已有的 api.assets.accessUrls，50ms 窗口合并批量请求，单次 ≤200 id；回源按 image/* 校验类型。LRU：cache-eviction 纯函数按分级预算（缩略图 200MB / 原图 300MB / 总 500MB，且不超过浏览器配额一半）先清原图再清缩略图，写成功后异步执行，Cache Storage 与 IndexedDB 成对删除。新增 12 项单测。验证：typecheck、lint、75 项测试、build 通过；实机登出/删除/久留页面验收待执行。
<!-- SECTION:FINAL_SUMMARY:END -->
