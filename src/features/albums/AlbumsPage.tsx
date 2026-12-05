import { useInfiniteQuery } from "@tanstack/react-query";
import { Add01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";

import { AlbumCard } from "@/components/album/AlbumCard";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadMoreSentinel } from "@/components/ui/load-more";
import { PageSkeleton } from "@/components/ui/skeleton";
import { countLabel } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";

export function AlbumsPage() {
  const {
    data,
    isPending,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: queryKeys.albumList,
    queryFn: ({ pageParam, signal }) => api.albums.list({ cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  if (isPending) return <PageSkeleton />;

  if (error) {
    return (
      <ErrorState
        title="相册没能加载出来。"
        message={error.message}
        onRetry={() => void refetch()}
      />
    );
  }

  const list = data?.pages.flatMap((page) => page.items) ?? [];
  const totals = data?.pages[0]?.totals;
  const moments =
    totals?.moments ?? list.reduce((total, album) => total + album.momentCount, 0);
  const photos =
    totals?.photos ?? list.reduce((total, album) => total + album.photoCount, 0);

  return (
    <div className="motion-fade space-y-12">
      <header className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[10px] tracking-[0.3em] text-neutral-450 uppercase">
              相册
            </p>
            <h1 className="mt-3 text-4xl leading-[1.06] sm:text-5xl">我的相册</h1>
          </div>

          <Link
            to="/albums/new"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-neutral-0 px-5 text-[13px] font-medium text-neutral-1000 transition-colors hover:bg-neutral-200"
          >
            <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
            创建相册
          </Link>
        </div>

        <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t border-line pt-5 text-[13px]">
          <div className="flex items-baseline gap-2">
            <dt className="text-neutral-450">相册</dt>
            <dd className="tabular-nums">{totals?.albums ?? list.length}</dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-neutral-450">瞬间</dt>
            <dd className="tabular-nums">{moments}</dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-neutral-450">照片</dt>
            <dd className="tabular-nums">{photos}</dd>
          </div>
        </dl>
      </header>

      {list.length === 0 ? (
        <EmptyState
          title="给你的岁月留一个书架。"
          description={
            <>
              每本相册都是一条独立的时间线。
              <br />
              为某一年、某次旅行或人生的某个章节建一本——名字随时可以改。
            </>
          }
        />
      ) : (
        <>
          <p className="text-[11px] text-neutral-450">
            {countLabel(totals?.albums ?? list.length, "本相册")} · 按最近更新排序
          </p>
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
          <LoadMoreSentinel
            active={Boolean(hasNextPage) && !isFetchingNextPage}
            onVisible={() => void fetchNextPage()}
          />
        </>
      )}
    </div>
  );
}
