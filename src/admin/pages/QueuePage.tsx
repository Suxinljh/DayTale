import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";

import { ErrorState } from "@/components/ui/error-state";
import { notify } from "@/components/ui/toast";

import { adminApi } from "../api";
import { actionClass, LoadMore, Panel, Pill, Table, Td } from "../components/ui";

const STATUS_TABS = [
  { value: "", label: "全部" },
  { value: "failed", label: "失败" },
  { value: "pending", label: "待处理" },
  { value: "processing", label: "处理中" },
  { value: "done", label: "已完成" },
];

function formatTime(ms: number | null): string {
  return ms ? new Date(ms).toLocaleString("zh-CN", { hour12: false }) : "—";
}

const STAGE_LABELS: Record<string, string> = {
  deletionJobs: "清理队列",
  abandonedAssets: "废弃上传",
  deletedContainers: "容器残留",
  staleDrafts: "过期草稿",
  expiredRows: "历史记录",
};

export function QueuePage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");

  const jobs = useInfiniteQuery({
    queryKey: ["admin", "jobs", status],
    queryFn: ({ pageParam, signal }) =>
      adminApi.jobs({ status: status || undefined, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const runs = useQuery({
    queryKey: ["admin", "runs"],
    queryFn: ({ signal }) => adminApi.cleanupRuns(signal),
  });

  const retry = useMutation({
    mutationFn: (jobId: string) => adminApi.retryJob(jobId),
    onSuccess: () => {
      notify("已重新入队，下一轮 cron 会执行。");
      queryClient.invalidateQueries({ queryKey: ["admin", "jobs"] });
    },
    onError: (error: unknown) =>
      notify(error instanceof Error ? error.message : "重试失败"),
  });

  const items = jobs.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[24px] leading-none">清理任务</h1>
        <p className="mt-2 text-[12px] text-muted">
          R2 物理删除只由 cron 执行；这里只排队、重试和查看运行结果。
        </p>
      </div>

      <div className="flex flex-wrap gap-1 text-[12px]">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setStatus(tab.value)}
            className={
              status === tab.value
                ? "rounded-full bg-neutral-0/[0.1] px-3 py-1.5 text-ink"
                : "rounded-full px-3 py-1.5 text-muted hover:text-ink"
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      <Panel title="任务队列">
        {jobs.isPending ? (
          <p className="px-5 py-8 text-[12px] text-muted">加载中…</p>
        ) : jobs.error ? (
          <ErrorState message={jobs.error.message} onRetry={() => jobs.refetch()} />
        ) : (
          <>
            <Table
              head={["对象", "状态", "尝试", "下次尝试", "错误", ""]}
              empty={items.length === 0}
            >
              {items.map((item) => (
                <tr key={item.id}>
                  <Td className="max-w-[360px]">
                    <p className="truncate font-mono text-[11px] text-ink">
                      {item.objectKey}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {item.assetId ? `asset ${item.assetId.slice(0, 8)}` : "无关联资产"}
                    </p>
                  </Td>
                  <Td>
                    <Pill
                      tone={
                        item.status === "done"
                          ? "ok"
                          : item.status === "failed"
                            ? "danger"
                            : item.status === "processing"
                              ? "warn"
                              : "neutral"
                      }
                    >
                      {item.status}
                    </Pill>
                  </Td>
                  <Td>{item.attemptCount}</Td>
                  <Td>{formatTime(item.nextAttemptAt)}</Td>
                  <Td className="max-w-[260px] truncate text-[11px] text-red-400/80">
                    {item.lastError ?? "—"}
                  </Td>
                  <Td>
                    {item.status === "failed" ? (
                      <button
                        type="button"
                        className={actionClass}
                        disabled={retry.isPending}
                        onClick={() => retry.mutate(item.id)}
                      >
                        重试
                      </button>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </Table>
            <LoadMore
              hasMore={Boolean(jobs.hasNextPage)}
              busy={jobs.isFetchingNextPage}
              onClick={() => jobs.fetchNextPage()}
            />
          </>
        )}
      </Panel>

      <Panel title="Cron 运行历史">
        {runs.isPending ? (
          <p className="px-5 py-8 text-[12px] text-muted">加载中…</p>
        ) : (
          <Table
            head={["开始时间", "状态", "耗时", "阶段结果", "错误"]}
            empty={(runs.data?.items.length ?? 0) === 0}
          >
            {(runs.data?.items ?? []).map((run) => (
              <tr key={run.id}>
                <Td>{formatTime(run.startedAt)}</Td>
                <Td>
                  <Pill
                    tone={
                      run.status === "ok"
                        ? "ok"
                        : run.status === "partial"
                          ? "warn"
                          : "danger"
                    }
                  >
                    {run.status}
                  </Pill>
                </Td>
                <Td>
                  {Math.max(0, Math.round((run.finishedAt - run.startedAt) / 1000))}s
                </Td>
                <Td className="text-[11px]">
                  {Object.entries(run.stats)
                    .map(
                      ([stage, value]) =>
                        `${STAGE_LABELS[stage] ?? stage} ${value.processed}`,
                    )
                    .join(" · ")}
                </Td>
                <Td className="max-w-[260px] truncate text-[11px] text-red-400/80">
                  {run.errorSummary ?? "—"}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}
