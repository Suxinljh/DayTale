import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import {
  Add01FreeIcons,
  ArrowLeft01FreeIcons,
  Delete02FreeIcons,
  StarFreeIcons,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useNavigate, useParams } from "react-router";

import { Timeline } from "@/components/timeline/Timeline";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CoverStack } from "@/components/ui/cover-stack";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { MoreMenu } from "@/components/ui/more-menu";
import { PageSkeleton } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { formatRelativeTime, countLabel } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";
import { imageCache } from "@/features/image-cache/core/cache-manager";
import { useImageCache } from "@/features/image-cache/react/image-cache-context";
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
  const navigate = useNavigate();
  const { accountId } = useImageCache();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
        queryClient.invalidateQueries({ queryKey: queryKeys.album(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
      ]);
    },
  });

  const unfeatureMutation = useMutation({
    mutationFn: () => api.albums.unfeature(albumId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
        queryClient.invalidateQueries({ queryKey: queryKeys.album(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
      ]);
    },
  });

  /**
   * Optimistic: the switcher list and the albums page drop the album before the
   * request lands, then we step back to the grid that no longer contains it. A
   * failed delete restores both lists and says so.
   */
  const deleteMutation = useMutation({
    mutationFn: (album: AlbumSummary) => api.albums.remove(album.id),
    onMutate: async (album) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.albums });

      const previousAll = queryClient.getQueryData<AlbumSummary[]>(queryKeys.albumAll);
      const previousList = queryClient.getQueryData<InfiniteData<AlbumListPage>>(
        queryKeys.albumList,
      );

      queryClient.setQueryData<AlbumSummary[]>(queryKeys.albumAll, (current) =>
        current?.filter((item) => item.id !== album.id),
      );
      queryClient.setQueryData<InfiniteData<AlbumListPage>>(
        queryKeys.albumList,
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page, index) => ({
              ...page,
              items: page.items.filter((item) => item.id !== album.id),
              totals:
                index === 0 && page.totals
                  ? {
                      albums: Math.max(0, page.totals.albums - 1),
                      moments: Math.max(0, page.totals.moments - album.momentCount),
                      photos: Math.max(0, page.totals.photos - album.photoCount),
                    }
                  : page.totals,
            })),
          },
      );

      navigate("/albums", { replace: true });
      return { previousAll, previousList };
    },
    onError: (_error, _album, context) => {
      if (context?.previousAll) {
        queryClient.setQueryData(queryKeys.albumAll, context.previousAll);
      }
      if (context?.previousList) {
        queryClient.setQueryData(queryKeys.albumList, context.previousList);
      }
      notify("删除相册失败，已恢复。");
    },
    onSuccess: async (_result, album) => {
      // Album delete cascades to its moments and photos, so all their bytes go too.
      if (accountId) {
        await imageCache.purgeAlbum(accountId, album.id).catch(() => undefined);
      }
      queryClient.removeQueries({ queryKey: queryKeys.album(album.id) });
      queryClient.removeQueries({ queryKey: queryKeys.albumTimeline(album.id) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
        queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
      ]);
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
          <div className="flex items-start justify-between gap-4">
            <h1 className="min-w-0 text-4xl leading-[1.06] sm:text-5xl">{album.title}</h1>
            <MoreMenu
              label="相册操作"
              className="mt-1.5"
              actions={[
                {
                  key: "delete",
                  label: "删除相册",
                  icon: Delete02FreeIcons,
                  onSelect: () => setConfirmingDelete(true),
                },
              ]}
            />
          </div>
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
              <button
                type="button"
                onClick={() => unfeatureMutation.mutate()}
                disabled={unfeatureMutation.isPending}
                className="border border-brand-a240 bg-brand-a140 inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] text-brand-300 transition-colors hover:bg-brand-a240/60 disabled:opacity-50"
              >
                <HugeiconsIcon icon={StarFreeIcons} aria-hidden className="size-4" />
                取消精选
              </button>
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

      <ConfirmDialog
        isOpen={confirmingDelete}
        title={`删除「${album.title}」？`}
        body={
          <>
            这本相册、其中的 {countLabel(album.momentCount, "个瞬间")}和{" "}
            {countLabel(album.photoCount, "张照片")}将移入回收站。移入回收站后，7
            天内可在「设置」中恢复，到期自动永久清理。
          </>
        }
        confirmLabel="删除相册"
        pendingLabel="正在删除…"
        isPending={deleteMutation.isPending}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => deleteMutation.mutate(album)}
      />
    </div>
  );
}
