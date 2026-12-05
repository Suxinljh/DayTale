import { useInfiniteQuery } from "@tanstack/react-query";

import { ErrorState } from "@/components/ui/error-state";

import { adminApi } from "../api";
import { LoadMore, Panel } from "../components/ui";

function formatTime(ms: number): string {
  return new Date(ms).toLocaleString("zh-CN", { hour12: false });
}

/**
 * Release timeline (Admin Console PRD §5.8). One entry per deploy, carrying the
 * commit messages that shipped with it; newest first, like a changelog.
 */
export function ChangelogPage() {
  const releases = useInfiniteQuery({
    queryKey: ["admin", "deployments"],
    queryFn: ({ pageParam, signal }) =>
      adminApi.deployments({ cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const items = releases.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[24px] leading-none">更新日志</h1>
        <p className="mt-2 text-[12px] text-muted">
          每次部署一个版本，记录本次随包上线的提交。
        </p>
      </div>

      <Panel>
        {releases.isPending ? (
          <p className="px-5 py-8 text-[12px] text-muted">加载中…</p>
        ) : releases.error ? (
          <ErrorState
            message={releases.error.message}
            onRetry={() => releases.refetch()}
          />
        ) : items.length === 0 ? (
          <p className="px-5 py-8 text-[12px] text-muted">还没有部署记录。</p>
        ) : (
          <>
            <ol className="mx-5 my-6 border-l border-line">
              {items.map((release) => (
                <li key={release.id} className="relative pb-9 pl-6 last:pb-0">
                  <span
                    aria-hidden
                    className="absolute top-[7px] -left-[4.5px] h-[9px] w-[9px] rounded-full border border-line bg-paper"
                  />
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h2 className="font-display text-[20px] leading-none">
                      {release.version}
                    </h2>
                    <time className="text-[12px] text-muted">
                      {formatTime(release.deployedAt)}
                    </time>
                    {release.workerVersionId ? (
                      <span className="font-mono text-[11px] text-muted">
                        {release.workerVersionId.slice(0, 8)}
                      </span>
                    ) : null}
                  </div>

                  {release.commits.length > 0 ? (
                    <ul className="mt-3 flex flex-col gap-2">
                      {release.commits.map((commit) => (
                        <li
                          key={commit.sha}
                          className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[13px]"
                        >
                          {commit.type ? (
                            <span className="rounded-full bg-neutral-0/[0.08] px-2 py-0.5 font-mono text-[10px] text-neutral-300">
                              {commit.type}
                            </span>
                          ) : null}
                          <span className="text-ink">{commit.subject}</span>
                          <span className="font-mono text-[11px] text-muted">
                            {commit.shortSha}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-[12px] text-muted">这次部署没有新的提交。</p>
                  )}
                </li>
              ))}
            </ol>
            <LoadMore
              hasMore={Boolean(releases.hasNextPage)}
              busy={releases.isFetchingNextPage}
              onClick={() => releases.fetchNextPage()}
            />
          </>
        )}
      </Panel>
    </div>
  );
}
