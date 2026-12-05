import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { formatBytes } from "@/lib/format";

import { adminApi, AdminApiError } from "../api";
import { Panel, Pill, StatCard } from "../components/ui";

function formatTime(ms: number | null): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("zh-CN", { hour12: false });
}

const STAGE_LABELS: Record<string, string> = {
  deletionJobs: "清理队列",
  abandonedAssets: "废弃上传",
  deletedContainers: "容器残留",
  staleDrafts: "过期草稿",
  expiredRows: "历史记录",
};

function TrendChart({
  points,
}: {
  points: { day: string; uploads: number; signups: number }[];
}) {
  const width = 720;
  const height = 150;
  const padding = 10;
  const usable = width - padding * 2;
  const slot = usable / Math.max(points.length, 1);
  const max = Math.max(1, ...points.map((point) => point.uploads));

  return (
    <div className="px-5 py-4">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[150px] w-full">
        {points.map((point, index) => {
          const barHeight = (point.uploads / max) * (height - 40);
          const x = padding + slot * index + slot * 0.2;
          return (
            <g key={point.day}>
              <rect
                x={x}
                y={height - 24 - barHeight}
                width={slot * 0.6}
                height={Math.max(barHeight, point.uploads > 0 ? 2 : 0)}
                rx={2}
                fill="rgb(230 230 230 / 0.35)"
              >
                <title>{`${point.day} · 上传 ${point.uploads} 张`}</title>
              </rect>
              {point.signups > 0 ? (
                <circle
                  cx={x + slot * 0.3}
                  cy={height - 26}
                  r={2.5}
                  fill="rgb(167 139 250 / 0.9)"
                >
                  <title>{`${point.day} · 新增 ${point.signups} 人`}</title>
                </circle>
              ) : null}
            </g>
          );
        })}
        <text x={padding} y={height - 6} fontSize={9} fill="rgb(115 115 115)">
          {points[0]?.day ?? ""}
        </text>
        <text
          x={width - padding}
          y={height - 6}
          fontSize={9}
          fill="rgb(115 115 115)"
          textAnchor="end"
        >
          {points.at(-1)?.day ?? ""}
        </text>
      </svg>
      <div className="mt-2 flex gap-4 text-[11px] text-muted">
        <span>柱：每日上传</span>
        <span>点：每日新增用户</span>
      </div>
    </div>
  );
}

export function OverviewPage() {
  const overview = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: ({ signal }) => adminApi.overview(signal),
  });

  if (overview.isPending) return <PageSkeleton />;
  if (overview.error) {
    const error = overview.error;
    return (
      <ErrorState
        message={
          error instanceof AdminApiError && error.status === 404
            ? "当前账号没有管理台权限。"
            : error.message
        }
        onRetry={() => overview.refetch()}
      />
    );
  }

  const data = overview.data;
  const lastRun = data.cleanup.lastRun;
  const unhealthy = data.cleanup.failed > 0 || lastRun?.status !== "ok";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[24px] leading-none">概览</h1>
        <p className="mt-2 text-[12px] text-muted">全站规模、存储与清理链路健康度。</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="用户总数"
          value={String(data.users.total)}
          hint={`近 7 天新增 ${data.users.newLast7Days}`}
        />
        <StatCard
          label="照片总数"
          value={String(data.content.photos)}
          hint={`相册 ${data.content.albums} · 瞬间 ${data.content.moments}`}
        />
        <StatCard
          label="逻辑存储用量"
          value={formatBytes(data.storage.bytesUsed)}
          hint="已发布照片之和（D1 口径）"
        />
        <StatCard
          label="待清理任务"
          value={String(data.storage.orphanJobs)}
          hint={`失败 ${data.cleanup.failed} · 处理中 ${data.cleanup.processing}`}
          tone={data.cleanup.failed > 0 ? "danger" : "default"}
        />
      </div>

      <Panel title="近 30 天趋势">
        <TrendChart points={data.trend} />
      </Panel>

      <Panel
        title="清理链路"
        actions={
          unhealthy ? <Pill tone="warn">需要关注</Pill> : <Pill tone="ok">正常</Pill>
        }
      >
        {lastRun ? (
          <div className="px-5 py-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
              <span className="text-muted">最近运行</span>
              <span className="text-ink">{formatTime(lastRun.startedAt)}</span>
              <Pill
                tone={
                  lastRun.status === "ok"
                    ? "ok"
                    : lastRun.status === "partial"
                      ? "warn"
                      : "danger"
                }
              >
                {lastRun.status}
              </Pill>
              <span className="text-muted">
                耗时{" "}
                {Math.max(0, Math.round((lastRun.finishedAt - lastRun.startedAt) / 1000))}
                s
              </span>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {Object.entries(lastRun.stats).map(([stage, value]) => (
                <div
                  key={stage}
                  className="rounded-lg border border-line px-3 py-2 text-[12px]"
                >
                  <p className="text-muted">{STAGE_LABELS[stage] ?? stage}</p>
                  <p className="mt-1 text-ink">
                    {value.processed}
                    {value.failed > 0 ? (
                      <span className="ml-2 text-red-400">失败 {value.failed}</span>
                    ) : null}
                  </p>
                </div>
              ))}
            </div>

            {lastRun.errorSummary ? (
              <p className="mt-3 break-all text-[11px] text-red-400/80">
                {lastRun.errorSummary}
              </p>
            ) : null}
          </div>
        ) : (
          <EmptyState
            title="还没有运行记录"
            description="下一轮 cron 结束后这里会出现结果。"
          />
        )}

        <div className="flex flex-wrap gap-4 border-t border-line px-5 py-3 text-[12px]">
          <Link className="text-muted hover:text-ink" to="/queue">
            清理任务（失败 {data.cleanup.failed}）→
          </Link>
          <Link className="text-muted hover:text-ink" to="/queue">
            过期草稿待清理 {data.cleanup.staleDrafts}
          </Link>
        </div>
      </Panel>
    </div>
  );
}
