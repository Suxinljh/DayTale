import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Star } from "lucide-react";
import { Link, useParams } from "react-router";

import { Timeline } from "@/components/timeline/Timeline";
import { Cover } from "@/components/ui/cover";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { formatRelativeTime, pluralize } from "@/lib/format";
import { api } from "@/services/api-client";

export function AlbumPage() {
  const { albumId = "" } = useParams();
  const queryClient = useQueryClient();

  const albumQuery = useQuery({
    queryKey: ["album", albumId],
    queryFn: () => api.albums.get(albumId),
    enabled: Boolean(albumId),
  });

  const timelineQuery = useQuery({
    queryKey: ["album", albumId, "timeline"],
    queryFn: () => api.albums.timeline(albumId),
    enabled: Boolean(albumId),
  });

  const featureMutation = useMutation({
    mutationFn: () => api.albums.feature(albumId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["albums"] });
      await queryClient.invalidateQueries({ queryKey: ["album", albumId] });
    },
  });

  if (albumQuery.isPending || timelineQuery.isPending) return <PageSkeleton />;

  if (albumQuery.error || !albumQuery.data) {
    return (
      <ErrorState
        title="Album not found."
        message="It may have been deleted, or it belongs to another account."
        onRetry={() => void albumQuery.refetch()}
      />
    );
  }

  const album = albumQuery.data;
  const moments = timelineQuery.data ?? [];

  return (
    <div className="space-y-12">
      <Link to="/albums" className="text-sm text-muted hover:text-ink">
        ← All albums
      </Link>

      <header className="grid gap-8 sm:grid-cols-[minmax(0,1fr)_18rem] sm:items-end">
        <div>
          <p className="text-xs tracking-[0.2em] text-muted uppercase">
            Album · created {formatRelativeTime(album.createdAt)}
          </p>
          <h1 className="mt-3 text-4xl sm:text-5xl">{album.title}</h1>
          {album.description ? (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
              {album.description}
            </p>
          ) : null}

          <p className="mt-5 text-xs text-muted">
            {pluralize(album.momentCount, "moment")} ·{" "}
            {pluralize(album.photoCount, "photo")} · updated{" "}
            {formatRelativeTime(album.updatedAt)}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to={`/albums/${album.id}/moments/new`}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink/85"
            >
              <Plus aria-hidden className="size-4" />
              Create moment
            </Link>

            {!album.featured ? (
              <button
                type="button"
                onClick={() => featureMutation.mutate()}
                disabled={featureMutation.isPending}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-5 text-sm text-muted transition-colors hover:border-ink/40 hover:text-ink disabled:opacity-50"
              >
                <Star aria-hidden className="size-4" />
                Set as featured
              </button>
            ) : (
              <span className="inline-flex items-center gap-2 text-xs tracking-[0.12em] text-accent uppercase">
                <Star aria-hidden className="size-3.5" />
                Featured album
              </span>
            )}
          </div>
        </div>

        <Cover
          src={album.coverUrl}
          alt={album.coverUrl ? `${album.title} cover` : ""}
          seed={album.id}
          ratioClassName="aspect-[4/3]"
        />
      </header>

      {moments.length === 0 ? (
        <EmptyState
          eyebrow="No moments yet"
          title="Your story starts here."
          description="A moment is one event — a day at the sea, a birthday, a walk with no particular plan. Add photos and a date, and it takes its place on the timeline."
          action={
            <Link
              to={`/albums/${album.id}/moments/new`}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-sm font-medium text-paper transition-colors hover:bg-ink/85"
            >
              <Plus aria-hidden className="size-4" />
              Create your first moment
            </Link>
          }
        />
      ) : (
        <Timeline moments={moments} albumId={album.id} />
      )}
    </div>
  );
}
