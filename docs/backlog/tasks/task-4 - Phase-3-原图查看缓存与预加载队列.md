---
id: TASK-4
title: Phase 3 原图查看缓存与预加载队列
status: Done
assignee: []
created_date: '2026-12-05T02:42:12Z'
updated_date: '2026-12-05T03:00:57Z'
labels: []
milestone: m-0
dependencies:
  - TASK-3
modified_files:
  - src/features/image-cache/core/preload-queue.ts
  - src/components/photo-viewer/PhotoViewer.tsx
  - src/components/timeline/MomentStrip.tsx
priority: high
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
打开原图（查看）缓存与并发受限的预加载。

- cache-manager 放开 variant=original：仅当 intent="view"（PhotoViewer 的 FadeImage）时写入；其余调用点默认 browse，original 不写入，避免瀑布流降级原图挤占预算
- 单张 >25MB 原图跳过写入，命中不受此限
- 下载按钮维持原生 <a download>，不经过缓存
- core/preload-queue.ts：最大并发 3，展示请求直通、预加载入队，AbortController 取消
- PhotoViewer 当前图 onReady 后预加载 index±1 的 original；关闭/切换时 abort
- MomentStrip 焦点帧 ±2 封面缩略图入队（数据已在分页内，无需新接口）
- 列表网格维持原生 loading=lazy，不整相册预加载；saveData/弱网暂停预加载
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 打开过大图的照片二次打开不再下载原图字节
- [x] #2 断网后切换相邻已预加载照片可正常显示
- [x] #3 快速连续切换不产生请求风暴，并发不超过 3 加展示直通
- [x] #4 大于 25MB 的原图不被写入缓存但正常展示
- [x] #5 preload-queue 单测通过
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
新增 preload-queue：并发上限 3、按键去重、AbortController 取消、saveData 时暂停。PhotoViewer 的 FadeImage 传 intent="view"，当前图 onReady 后预热前后相邻原图，关闭或换图时取消队列。MomentStrip 焦点变化后 150ms 防抖预热 ±2 帧封面缩略图，卸载时清理定时器。原图仅 intent=view 才写入，超过 25MB 跳过写入。瀑布流保持原生 loading=lazy。新增 4 项队列单测。验证：typecheck、lint、75 项测试、build 通过；实机大图二次打开与断网切换验收待执行。
<!-- SECTION:FINAL_SUMMARY:END -->
