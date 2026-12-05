import { useQuery } from "@tanstack/react-query";

import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { formatBytes } from "@/lib/format";

import { adminApi } from "../api";
import { Panel } from "../components/ui";

const LINKS = [
  {
    label: "Workers 日志",
    href: "https://dash.cloudflare.com/?to=/:account/workers-and-pages",
  },
  { label: "D1 数据库", href: "https://dash.cloudflare.com/?to=/:account/workers/d1" },
  { label: "R2 存储桶", href: "https://dash.cloudflare.com/?to=/:account/r2" },
  { label: "Zero Trust / Access", href: "https://one.dash.cloudflare.com/" },
];

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-3 text-[13px]">
      <span className="text-muted">{label}</span>
      <span className="text-ink">{value}</span>
    </div>
  );
}

export function SystemPage() {
  const info = useQuery({
    queryKey: ["admin", "system"],
    queryFn: ({ signal }) => adminApi.systemInfo(signal),
  });

  if (info.isPending) return <PageSkeleton />;
  if (info.error) {
    return <ErrorState message={info.error.message} onRetry={() => info.refetch()} />;
  }

  const data = info.data;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[24px] leading-none">系统</h1>
        <p className="mt-2 text-[12px] text-muted">
          只读运行配置。密钥、`.dev.vars` 与签名 URL 永远不会出现在这里。
        </p>
      </div>

      <Panel title="上传与地址">
        <div className="divide-y divide-line">
          <Row label="单文件上限" value={formatBytes(data.upload.maxBytes)} />
          <Row label="单次上传数量" value={`${data.upload.maxFiles} 张`} />
          <Row label="访问地址有效期" value={`${data.urls.accessTtlSeconds}s`} />
          <Row label="上传地址有效期" value={`${data.urls.uploadTtlSeconds}s`} />
          <Row label="草稿保留" value={`${data.drafts.retentionDays} 天`} />
        </div>
      </Panel>

      <Panel title="调度与限流">
        <div className="divide-y divide-line">
          <Row label="Cron 计划" value={data.queue.cronSchedule} />
          <Row label="读取限流（次/分）" value={String(data.rateLimits.read)} />
          <Row label="写入限流（次/分）" value={String(data.rateLimits.write)} />
          <Row label="上传限流（次/分）" value={String(data.rateLimits.upload)} />
          <Row label="管理台限流（次/分）" value={String(data.rateLimits.admin)} />
          <Row label="构建提交" value={data.build.commit ?? "未注入"} />
          <Row label="构建时间" value={data.build.builtAt ?? "未注入"} />
        </div>
      </Panel>

      <Panel title="Cloudflare 控制台">
        <div className="flex flex-wrap gap-4 px-5 py-4 text-[12px]">
          {LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              target="_blank"
              rel="noreferrer"
              className="text-muted hover:text-ink"
            >
              {item.label} ↗
            </a>
          ))}
        </div>
      </Panel>
    </div>
  );
}
