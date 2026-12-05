---
id: TASK-5
title: Phase 4 设置页「缓存与存储」分区
status: Done
assignee: []
created_date: '2026-12-05T02:42:24Z'
updated_date: '2026-12-05T03:01:00Z'
labels: []
milestone: m-0
dependencies:
  - TASK-3
modified_files:
  - src/features/image-cache/stats/cache-stats.ts
  - src/features/settings/SettingsPage.tsx
  - src/lib/query-keys.ts
priority: medium
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
在 SettingsPage 增加缓存与存储分区（复用现有 settings 分区样式与 components/ui 原语）：总占用与软上限、缩略图/原图分级占用、navigator.storage.estimate() 设备存储、持久化状态与申请 persist()、清理全部图片缓存按钮与结果反馈。清理只动本地，不触碰 R2 与照片元数据。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 设置页可查看总占用与分级占用并一键清理
- [x] #2 清理后 R2 照片与照片元数据不受影响
- [x] #3 展示设备存储估算与持久化状态，可申请持久存储
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增 stats/cache-stats：聚合本机缓存总占用与缩略图/原图分级占用，读取 navigator.storage 的 usage/quota 与持久化状态，提供申请持久存储与清空账户缓存。设置页新增「图片缓存」分区（导航同步增加入口）：展示占用、分级占用、设备配额、持久化状态，提供「申请持久存储」与「清理」按钮，清理后自动刷新统计。清理只动本地字节，不触碰 R2 与照片元数据。验证：typecheck、lint、75 项测试、build 通过；实机点按验收待执行。
<!-- SECTION:FINAL_SUMMARY:END -->
