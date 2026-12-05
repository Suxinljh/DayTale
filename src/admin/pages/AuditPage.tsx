import { useInfiniteQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { ErrorState } from "@/components/ui/error-state";

import { adminApi } from "../api";
import { inputClass, LoadMore, Panel, Table, Td } from "../components/ui";

const TARGETS = [
  { value: "", label: "全部" },
  { value: "user", label: "用户" },
  { value: "album", label: "相册" },
  { value: "moment", label: "瞬间" },
  { value: "asset", label: "照片" },
  { value: "deletion_job", label: "清理任务" },
  { value: "storage", label: "存储" },
];

function formatTime(ms: number): string {
  return new Date(ms).toLocaleString("zh-CN", { hour12: false });
}

export function AuditPage() {
  const [action, setAction] = useState("");
  const [targetType, setTargetType] = useState("");
  const [filters, setFilters] = useState({ action: "", targetType: "" });

  const logs = useInfiniteQuery({
    queryKey: ["admin", "audit", filters],
    queryFn: ({ pageParam, signal }) =>
      adminApi.auditLogs(
        {
          action: filters.action || undefined,
          targetType: filters.targetType || undefined,
          cursor: pageParam,
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFilters({ action: action.trim(), targetType });
  };

  const items = logs.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[24px] leading-none">审计日志</h1>
        <p className="mt-2 text-[12px] text-muted">
          所有管理台写操作都会落库，只能追加，不能修改或删除。
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <input
          className={inputClass}
          placeholder="操作，例如 user.ban"
          value={action}
          onChange={(event) => setAction(event.target.value)}
        />
        <select
          className={inputClass}
          value={targetType}
          onChange={(event) => setTargetType(event.target.value)}
        >
          {TARGETS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="h-9 rounded-lg border border-line px-3 text-[12px] text-muted hover:text-ink"
        >
          筛选
        </button>
      </form>

      <Panel>
        {logs.isPending ? (
          <p className="px-5 py-8 text-[12px] text-muted">加载中…</p>
        ) : logs.error ? (
          <ErrorState message={logs.error.message} onRetry={() => logs.refetch()} />
        ) : (
          <>
            <Table
              head={["时间", "操作", "对象", "目标", "详情"]}
              empty={items.length === 0}
            >
              {items.map((item) => (
                <tr key={item.id}>
                  <Td className="whitespace-nowrap">{formatTime(item.createdAt)}</Td>
                  <Td className="font-mono text-[11px] text-ink">{item.action}</Td>
                  <Td>{item.targetType}</Td>
                  <Td className="font-mono text-[11px]">
                    {item.targetId ? `${item.targetId.slice(0, 8)}…` : "—"}
                  </Td>
                  <Td className="max-w-[320px] truncate text-[11px]">
                    {item.detail ? JSON.stringify(item.detail) : "—"}
                  </Td>
                </tr>
              ))}
            </Table>
            <LoadMore
              hasMore={Boolean(logs.hasNextPage)}
              busy={logs.isFetchingNextPage}
              onClick={() => logs.fetchNextPage()}
            />
          </>
        )}
      </Panel>
    </div>
  );
}
