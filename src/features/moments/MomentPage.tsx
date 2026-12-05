import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowLeft01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useParams } from "react-router";

import { PhotoMasonry } from "@/components/photo-gallery/PhotoMasonry";
import { PhotoViewer } from "@/components/photo-viewer/PhotoViewer";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadMoreSentinel } from "@/components/ui/load-more";
import { PageSkeleton } from "@/components/ui/skeleton";
import { formatEventDate, countLabel } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";
import type { AssetView } from "@shared/types";

export function MomentPage() {
  const { albumId = "", momentId = "" } = useParams();
  const queryClient = useQueryClient();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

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
    onSuccess: async () => {
      setViewerIndex(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.moment(momentId) }),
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
        <h1 className="text-4xl leading-[1.06] sm:text-5xl">{moment.title}</h1>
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
          onClose={() => setViewerIndex(null)}
          onNavigate={setViewerIndex}
          onDelete={(asset) => deleteMutation.mutate(asset)}
        />
      ) : null}
    </div>
  );
}
