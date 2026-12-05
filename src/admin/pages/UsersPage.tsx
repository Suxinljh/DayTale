import { useInfiniteQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";

import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";

import { adminApi } from "../api";
import { inputClass, LoadMore, Panel, Pill, Table, Td } from "../components/ui";

function formatDate(ms: number): string {
  return new Date(ms).toLocaleString("zh-CN", { hour12: false });
}

export function UsersPage() {
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");

  const list = useInfiniteQuery({
    queryKey: ["admin", "users", applied],
    queryFn: ({ pageParam, signal }) =>
      adminApi.users({ q: applied || undefined, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setApplied(query.trim());
  };

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-none">用户</h1>
          <p className="mt-2 text-[12px] text-muted">搜索账号、查看内容量与登录状态。</p>
        </div>
        <form onSubmit={submit} className="flex gap-2">
          <input
            className={inputClass}
            placeholder="邮箱或昵称"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="submit"
            className="h-9 rounded-lg border border-line px-3 text-[12px] text-muted hover:text-ink"
          >
            搜索
          </button>
        </form>
      </div>

      {list.isPending ? (
        <PageSkeleton />
      ) : list.error ? (
        <ErrorState message={list.error.message} onRetry={() => list.refetch()} />
      ) : (
        <Panel>
          <Table
            head={["账号", "注册时间", "相册", "照片", "状态"]}
            empty={items.length === 0}
          >
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-neutral-0/[0.03]">
                <Td>
                  <Link to={`/users/${item.id}`} className="block">
                    <span className="text-ink">{item.email}</span>
                    <span className="ml-2 text-[12px] text-muted">{item.name}</span>
                  </Link>
                </Td>
                <Td>{formatDate(item.createdAt)}</Td>
                <Td>{item.albumCount}</Td>
                <Td>{item.photoCount}</Td>
                <Td>
                  {item.banned ? (
                    <Pill tone="danger">已停用</Pill>
                  ) : item.role === "admin" ? (
                    <Pill tone="ok">管理员</Pill>
                  ) : (
                    <Pill>正常</Pill>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          <LoadMore
            hasMore={Boolean(list.hasNextPage)}
            busy={list.isFetchingNextPage}
            onClick={() => list.fetchNextPage()}
          />
        </Panel>
      )}
    </div>
  );
}
