import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { PhotoMasonry } from "@/components/photo-gallery/PhotoMasonry";
import { PhotoViewer } from "@/components/photo-viewer/PhotoViewer";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { formatEventDate, pluralize } from "@/lib/format";
import { api } from "@/services/api-client";
import type { AssetView } from "@shared/types";

export function MomentPage() {
  const { albumId = "", momentId = "" } = useParams();
  const queryClient = useQueryClient();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const momentQuery = useQuery({
    queryKey: ["moment", momentId],
    queryFn: () => api.moments.get(momentId),
    enabled: Boolean(momentId),
  });

  const assetsQuery = useQuery({
    queryKey: ["moment", momentId, "assets"],
    queryFn: () => api.moments.assets(momentId),
    enabled: Boolean(momentId),
  });

  const deleteMutation = useMutation({
    mutationFn: (asset: AssetView) => api.assets.remove(asset.id),
    onSuccess: async () => {
      setViewerIndex(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["moment", momentId] }),
        queryClient.invalidateQueries({ queryKey: ["album", albumId] }),
      ]);
    },
  });

  if (momentQuery.isPending || assetsQuery.isPending) return <PageSkeleton />;

  if (momentQuery.error || !momentQuery.data) {
    return (
      <ErrorState
        title="Moment not found."
        message="It may have been deleted, or it belongs to another account."
        onRetry={() => void momentQuery.refetch()}
      />
    );
  }

  const moment = momentQuery.data;
  const assets = assetsQuery.data ?? [];

  return (
    <div className="space-y-10">
      <Link to={`/albums/${albumId}`} className="text-sm text-muted hover:text-ink">
        ← {moment.albumTitle}
      </Link>

      <header className="max-w-3xl space-y-4 border-b border-line pb-8">
        <p className="text-xs tracking-[0.2em] text-muted uppercase">
          {formatEventDate(moment.eventDate)}
        </p>
        <h1 className="text-4xl sm:text-5xl">{moment.title}</h1>
        {moment.description ? (
          <p className="text-sm leading-relaxed text-muted">{moment.description}</p>
        ) : null}
        <p className="text-xs text-muted">
          {pluralize(assets.length, "photo")}
          {moment.status === "draft" ? " · draft — publish it to add it to the timeline" : ""}
        </p>
      </header>

      {assets.length === 0 ? (
        <EmptyState
          eyebrow="Nothing developed yet"
          title="No photos in this moment."
          description="This moment has no published photos yet. Add photos from the album timeline to bring it to life."
        />
      ) : (
        <PhotoMasonry assets={assets} onOpen={setViewerIndex} />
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
