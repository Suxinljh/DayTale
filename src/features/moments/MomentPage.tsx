import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowLeft01FreeIcons, Delete02FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useNavigate, useParams } from "react-router";

import { PhotoMasonry } from "@/components/photo-gallery/PhotoMasonry";
import { PhotoViewer } from "@/components/photo-viewer/PhotoViewer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadMoreSentinel } from "@/components/ui/load-more";
import { MoreMenu } from "@/components/ui/more-menu";
import { PageSkeleton } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { formatEventDate, countLabel } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";
import { imageCache } from "@/features/image-cache/core/cache-manager";
import { useImageCache } from "@/features/image-cache/react/image-cache-context";
import type { AlbumDetail, AssetView, MomentSummary, Page } from "@shared/types";

export function MomentPage() {
  const { albumId = "", momentId = "" } = useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { accountId } = useImageCache();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const momentQuery = useQuery({
    queryKey: queryKeys.moment(momentId),
    queryFn: ({ signal }) => api.moments.get(momentId, { signal }),
    enabled: Boolean(momentId),
  });

  const assetsQuery = useInfiniteQuery({
    queryKey: queryKeys.momentAssets(momentId),
    queryFn: ({ pageParam, signal }) =>
      api.moments.assets(momentId, { cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(momentId),
  });

  const deleteMutation = useMutation({
    mutationFn: (asset: AssetView) => api.assets.remove(asset.id),
    onSuccess: async (_result, asset) => {
      setViewerIndex(null);
      // The photo left the timeline (trash), so the local copy must not keep
      // showing it; a later restore simply re-fetches the bytes.
      if (accountId) {
        await imageCache.purgeAsset(accountId, asset.id).catch(() => undefined);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.moment(momentId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.album(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albumTimeline(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
      ]);
    },
  });

  /**
   * Optimistic: the timeline row and the album's counters drop the moment
   * before the request lands, so the page behind the dialog is already correct
   * when we navigate back. A failed delete puts both caches back.
   */
  const deleteMomentMutation = useMutation({
    mutationFn: (moment: MomentSummary) => api.moments.remove(moment.id),
    onMutate: async (moment) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: queryKeys.albumTimeline(albumId) }),
        queryClient.cancelQueries({ queryKey: queryKeys.album(albumId) }),
      ]);

      const previousTimeline = queryClient.getQueryData<
        InfiniteData<Page<MomentSummary>>
      >(queryKeys.albumTimeline(albumId));
      const previousAlbum = queryClient.getQueryData<AlbumDetail>(
        queryKeys.album(albumId),
      );

      queryClient.setQueryData<InfiniteData<Page<MomentSummary>>>(
        queryKeys.albumTimeline(albumId),
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              items: page.items.filter((item) => item.id !== moment.id),
            })),
          },
      );
      queryClient.setQueryData<AlbumDetail>(queryKeys.album(albumId), (current) =>
        current
          ? {
              ...current,
              momentCount: Math.max(0, current.momentCount - 1),
              photoCount: Math.max(0, current.photoCount - moment.photoCount),
              updatedAt: Date.now(),
            }
          : current,
      );

      navigate(`/albums/${albumId}`, { replace: true });
      return { previousTimeline, previousAlbum };
    },
    onError: (_error, _moment, context) => {
      if (context?.previousTimeline) {
        queryClient.setQueryData(
          queryKeys.albumTimeline(albumId),
          context.previousTimeline,
        );
      }
      if (context?.previousAlbum) {
        queryClient.setQueryData(queryKeys.album(albumId), context.previousAlbum);
      }
      notify("删除瞬间失败，已恢复。");
    },
    onSuccess: async (_result, moment) => {
      // The server is dropping the bytes, so the local copies must not outlive them.
      if (accountId) {
        await imageCache.purgeMoment(accountId, moment.id).catch(() => undefined);
      }
      queryClient.removeQueries({ queryKey: queryKeys.moment(moment.id) });
      queryClient.removeQueries({ queryKey: queryKeys.momentAssets(moment.id) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.album(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albumTimeline(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
      ]);
    },
  });

  // The viewer navigates within the loaded pages only, so the page it is about
  // to reach must already be fetched — pull it in two photos early.
  useEffect(() => {
    if (viewerIndex === null) return;
    const loaded =
      assetsQuery.data?.pages.reduce((count, page) => count + page.items.length, 0) ?? 0;
    if (
      viewerIndex >= loaded - 2 &&
      assetsQuery.hasNextPage &&
      !assetsQuery.isFetchingNextPage
    ) {
      void assetsQuery.fetchNextPage();
    }
  }, [viewerIndex, assetsQuery]);

  if (momentQuery.isPending || assetsQuery.isPending) return <PageSkeleton />;

  if (momentQuery.error || !momentQuery.data) {
    return (
      <ErrorState
        title="找不到这个瞬间。"
        message="它可能已被删除，或属于另一个账号。"
        onRetry={() => void momentQuery.refetch()}
      />
    );
  }

  const moment = momentQuery.data;
  const assets = assetsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="motion-fade space-y-10">
      <Link
        to={`/albums/${albumId}`}
        className="inline-flex items-center gap-1.5 text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
      >
        <HugeiconsIcon icon={ArrowLeft01FreeIcons} aria-hidden className="size-4" />
        {moment.albumTitle}
      </Link>

      <header className="max-w-3xl space-y-4 border-b border-line pb-8">
        <div className="flex items-start justify-between gap-4">
          <h1 className="min-w-0 text-4xl leading-[1.06] sm:text-5xl">{moment.title}</h1>
          <MoreMenu
            label="瞬间操作"
            className="mt-1.5"
            actions={[
              {
                key: "delete",
                label: "删除瞬间",
                icon: Delete02FreeIcons,
                onSelect: () => setConfirmingDelete(true),
              },
            ]}
          />
        </div>
        {moment.description ? (
          <p className="text-sm leading-relaxed text-neutral-450">{moment.description}</p>
        ) : null}
        <p className="text-[11px] text-neutral-450">
          {countLabel(moment.photoCount, "张照片")} · {formatEventDate(moment.eventDate)}
          {moment.status === "draft" ? " · 草稿 — 发布后才会出现在时间线上" : ""}
        </p>
      </header>

      {moment.photoCount === 0 ? (
        <EmptyState
          eyebrow="还没冲洗出来"
          title="这个瞬间还没有照片。"
          description="这个瞬间还没有已发布的照片。从相册时间线添加照片，让它丰满起来。"
        />
      ) : (
        <>
          <PhotoMasonry assets={assets} onOpen={setViewerIndex} />
          <LoadMoreSentinel
            active={Boolean(assetsQuery.hasNextPage) && !assetsQuery.isFetchingNextPage}
            onVisible={() => void assetsQuery.fetchNextPage()}
            label="正在加载更多照片…"
          />
        </>
      )}

      {viewerIndex !== null ? (
        <PhotoViewer
          assets={assets}
          index={viewerIndex}
          momentDate={moment.eventDate}
          deleting={deleteMutation.isPending}
          onClose={() => setViewerIndex(null)}
          onNavigate={setViewerIndex}
          onDelete={(asset) => deleteMutation.mutate(asset)}
        />
      ) : null}

      <ConfirmDialog
        isOpen={confirmingDelete}
        title={`删除「${moment.title}」？`}
        body={
          <>
            这个瞬间和其中的 {countLabel(moment.photoCount, "张照片")}
            将移入回收站。移入回收站后，7 天内可在「设置」中恢复，到期自动永久清理。
          </>
        }
        confirmLabel="删除瞬间"
        pendingLabel="正在删除…"
        isPending={deleteMomentMutation.isPending}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => deleteMomentMutation.mutate(moment)}
      />
    </div>
  );
}
