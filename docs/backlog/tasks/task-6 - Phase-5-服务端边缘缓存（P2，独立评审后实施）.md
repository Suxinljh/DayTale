---
id: TASK-6
title: Phase 5 服务端边缘缓存（P2，独立评审后实施）
status: To Do
assignee: []
created_date: '2026-12-05T02:42:31Z'
updated_date: '2026-12-05T03:01:10Z'
labels: []
milestone: m-0
dependencies: []
priority: low
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Worker 图片网关验签通过后先查 Cache API：以“同源 + 对象路径（去掉 exp/sig）”为 Cache Key，命中直接返回，未命中读 R2 后 ctx.waitUntil(cache.put)，副本 TTL 1h。鉴权永远先于缓存命中，返回浏览器响应头按 Phase 0。仅生产自定义域名生效，本地 dev 自动跳过。worker/jobs/cleanup.ts 物理删除时附带同 colo cache.delete 尽力清理，跨 colo 靠 TTL。上线前用 R2 指标对比 Class B 读取下降幅度。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 验签失败的请求不会命中边缘缓存
- [ ] #2 重复请求同一对象时 R2 Class B 读取显著下降
- [ ] #3 本地开发环境不启用边缘缓存且行为不变
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
按计划该阶段需独立评审后实施，本轮未开始。前置依赖：Phase 0 的验签与响应头已就绪，可直接在 imageHandler 内加 Cache API 分支。上线前需用 R2 Class B 指标对比命中率提升。
<!-- SECTION:NOTES:END -->
