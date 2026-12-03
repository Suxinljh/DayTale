import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus } from "lucide-react";
import { Link } from "react-router";

import { AlbumCard } from "@/components/album/AlbumCard";
import { Cover } from "@/components/ui/cover";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { formatRelativeTime, pluralize } from "@/lib/format";
import { api } from "@/services/api-client";

export function FeaturedPage() {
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

  if (!albums || albums.length === 0) {
    return (
      <EmptyState
        eyebrow="Featured"
        title="Your memories deserve a place."
        description="Start with your first album. Give a year, a trip, or a season its own timeline — then fill it with the moments you want to remember."
        action={
          <Link
            to="/albums/new"
            className="inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-base font-medium text-paper transition-colors hover:bg-ink/85"
          >
            Create your first album
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        }
      />
    );
  }

  const featured = albums.find((album) => album.featured) ?? albums[0]!;
  const others = albums.filter((album) => album.id !== featured.id);

  return (
    <div className="space-y-14">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-muted uppercase">Featured</p>
          <h1 className="mt-2 text-4xl sm:text-5xl">This is where you left off.</h1>
        </div>
        <Link
          to="/albums/new"
          className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink"
        >
          <Plus aria-hidden className="size-4" />
          New album
        </Link>
      </header>

      <Link to={`/albums/${featured.id}`} className="group block">
        <Cover
          src={featured.coverUrl}
          alt={featured.coverUrl ? `${featured.title} cover` : ""}
          seed={featured.id}
          ratioClassName="aspect-[16/9] sm:aspect-[21/9]"
        />
        <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-3xl sm:text-4xl">{featured.title}</h2>
            {featured.description ? (
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {featured.description}
              </p>
            ) : null}
            <p className="mt-4 text-xs tracking-wide text-muted">
              {pluralize(featured.momentCount, "moment")} ·{" "}
              {pluralize(featured.photoCount, "photo")} · updated{" "}
              {formatRelativeTime(featured.updatedAt)}
            </p>
          </div>

          <span className="inline-flex items-center gap-2 self-start rounded-full border border-ink px-6 py-3 text-sm transition-colors group-hover:bg-ink group-hover:text-paper sm:self-auto">
            Open album
            <ArrowRight aria-hidden className="size-4" />
          </span>
        </div>
      </Link>

      {others.length > 0 ? (
        <section className="space-y-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-2xl">Other albums</h2>
            <Link to="/albums" className="text-sm text-muted hover:text-ink">
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {others.slice(0, 6).map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
