import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import {
  Add01FreeIcons,
  ArrowLeft01FreeIcons,
  StarFreeIcons,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useParams } from "react-router";

import { Timeline } from "@/components/timeline/Timeline";
import { CoverStack } from "@/components/ui/cover-stack";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { formatRelativeTime, countLabel } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";
import type { AlbumPage as AlbumListPage, AlbumSummary } from "@shared/types";

/**
 * The albums page already holds every album it listed, so opening one that is in
 * cache must not scan the library a second time. A cold deep link still fetches.
 */
function findCachedAlbum(
  queryClient: QueryClient,
  albumId: string,
): AlbumSummary | undefined {
  const flat = queryClient.getQueryData<AlbumSummary[]>(queryKeys.albumAll);
  const cached = flat?.find((album) => album.id === albumId);
  if (cached) return cached;

  const paged = queryClient.getQueryData<InfiniteData<AlbumListPage>>(
    queryKeys.albumList,
  );
  return paged?.pages.flatMap((page) => page.items).find((album) => album.id === albumId);
}

export function AlbumPage() {
  const { albumId = "" } = useParams();
  const queryClient = useQueryClient();

  const albumQuery = useQuery({
    queryKey: queryKeys.album(albumId),
    queryFn: ({ signal }) => api.albums.get(albumId, { signal }),
    enabled: Boolean(albumId),
    initialData: () => findCachedAlbum(queryClient, albumId),
    staleTime: 60_000,
  });

  const timelineQuery = useInfiniteQuery({
    queryKey: queryKeys.albumTimeline(albumId),
    queryFn: ({ pageParam, signal }) =>
      api.albums.timeline(albumId, { cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(albumId),
  });

  const featureMutation = useMutation({
    mutationFn: () => api.albums.feature(albumId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.albums });
      await queryClient.invalidateQueries({ queryKey: queryKeys.album(albumId) });
    },
  });

  if (albumQuery.isPending || timelineQuery.isPending) return <PageSkeleton />;

  if (albumQuery.error || !albumQuery.data) {
    return (
      <ErrorState
        title="找不到这本相册。"
        message="它可能已被删除，或属于另一个账号。"
        onRetry={() => void albumQuery.refetch()}
      />
    );
  }

  const album = albumQuery.data;
  const moments = timelineQuery.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="motion-fade space-y-12">
      <Link
        to="/albums"
        className="inline-flex items-center gap-1.5 text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
      >
        <HugeiconsIcon icon={ArrowLeft01FreeIcons} aria-hidden className="size-4" />
        全部相册
      </Link>

      <header className="grid gap-8 sm:grid-cols-[minmax(0,1fr)_18rem] sm:items-end">
        <div>
          <h1 className="text-4xl leading-[1.06] sm:text-5xl">{album.title}</h1>
          {album.description ? (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-neutral-450">
              {album.description}
            </p>
          ) : null}

          <p className="mt-5 text-[11px] text-neutral-450">
            {countLabel(album.momentCount, "个瞬间")} ·{" "}
            {countLabel(album.photoCount, "张照片")} · 更新于{" "}
            {formatRelativeTime(album.updatedAt)} · 创建于{" "}
            {formatRelativeTime(album.createdAt)}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to={`/albums/${album.id}/moments/new`}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-neutral-0 px-5 text-[13px] font-medium text-neutral-1000 transition-colors hover:bg-neutral-200"
            >
              <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
              创建瞬间
            </Link>

            {!album.featured ? (
              <button
                type="button"
                onClick={() => featureMutation.mutate()}
                disabled={featureMutation.isPending}
                className="border border-bone-a200 bg-neutral-800 transition-colors hover:border-neutral-450 hover:bg-neutral-700 inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] text-neutral-200 disabled:opacity-50"
              >
                <HugeiconsIcon icon={StarFreeIcons} aria-hidden className="size-4" />
                设为精选
              </button>
            ) : (
              <span className="motion-fade-quick inline-flex items-center gap-2 text-[10px] tracking-[0.18em] text-neutral-200 uppercase">
                <HugeiconsIcon icon={StarFreeIcons} aria-hidden className="size-3.5" />
                精选相册
              </span>
            )}
          </div>
        </div>

        <CoverStack
          images={album.coverImages}
          alt={`${album.title} 封面`}
          ratioClassName="aspect-square"
          className="rounded-2xl"
        />
      </header>

      {moments.length === 0 ? (
        <EmptyState
          eyebrow="还没有瞬间"
          title="你的故事从这里开始。"
          description="一个瞬间就是一件事——海边的一天、一次生日、一场没有目的的散步。放上照片、选个日期，它就会落到时间线上。"
          action={
            <Link
              to={`/albums/${album.id}/moments/new`}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-neutral-0 px-6 text-[13px] font-medium text-neutral-1000 transition-colors hover:bg-neutral-200"
            >
              <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
              创建第一个瞬间
            </Link>
          }
        />
      ) : (
        <Timeline
          moments={moments}
          albumId={album.id}
          hasMore={Boolean(timelineQuery.hasNextPage)}
          onLoadMore={() => {
            if (timelineQuery.hasNextPage && !timelineQuery.isFetchingNextPage) {
              void timelineQuery.fetchNextPage();
            }
          }}
        />
      )}
    </div>
  );
}
