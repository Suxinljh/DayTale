import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Link } from "react-router";

import { AlbumCard } from "@/components/album/AlbumCard";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { pluralize } from "@/lib/format";
import { api } from "@/services/api-client";

export function AlbumsPage() {
  const { data: albums, isPending, error, refetch } = useQuery({
    queryKey: ["albums"],
    queryFn: api.albums.list,
  });

  if (isPending) return <PageSkeleton />;

  if (error) {
    return (
      <ErrorState
        title="We couldn't load your albums."
        message={error.message}
        onRetry={() => void refetch()}
      />
    );
  }

  const list = albums ?? [];
  const moments = list.reduce((total, album) => total + album.momentCount, 0);
  const photos = list.reduce((total, album) => total + album.photoCount, 0);

  return (
    <div className="space-y-12">
      <header className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-xs tracking-[0.2em] text-muted uppercase">Albums</p>
            <h1 className="mt-2 text-4xl sm:text-5xl">My Albums</h1>
          </div>

          <Link
            to="/albums/new"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink/85"
          >
            <Plus aria-hidden className="size-4" />
            Create album
          </Link>
        </div>

        <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t border-line pt-5 text-sm">
          <div className="flex items-baseline gap-2">
            <dt className="text-muted">Albums</dt>
            <dd>{list.length}</dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-muted">Moments</dt>
            <dd>{moments}</dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-muted">Photos</dt>
            <dd>{photos}</dd>
          </div>
        </dl>
      </header>

      {list.length === 0 ? (
        <EmptyState
          eyebrow="Nothing here yet"
          title="A shelf for your years."
          description="Every album is its own timeline. Create one for a year, a trip, or a chapter of your life — you can always rename it later."
        />
      ) : (
        <>
          <p className="text-xs text-muted">
            {pluralize(list.length, "album")} · sorted by last update
          </p>
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
