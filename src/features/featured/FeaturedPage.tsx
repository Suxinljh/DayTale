import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Add01FreeIcons, ArrowRight01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";

import { MomentStrip } from "@/components/timeline/MomentStrip";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { countLabel, formatEventDate } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { api } from "@/services/api-client";
import type { MomentSummary } from "@shared/types";

export function FeaturedPage() {
  const {
    data: albums,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.albumAll,
    // The switcher needs every album, not just the first page. The per-user cap
    // is 50, so a single 100-row page covers it.
    queryFn: ({ signal }) =>
      api.albums.list({ limit: 100, signal }).then((page) => page.items),
  });

  // Which album the page is showing. Starts on the featured one (settings, or
  // the most recently updated) and only changes for this visit.
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [focusedMoment, setFocusedMoment] = useState<MomentSummary | null>(null);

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

  if (!albums || albums.length === 0) {
    return (
      <EmptyState
        title="你的回忆，值得有个归处。"
        description={
          <>
            先建第一本相册。
            <br />
            给某一年、某次旅行或某个季节一条自己的时间线，再把想留住的瞬间放进去。
          </>
        }
        action={
          <Link
            to="/albums/new"
            className="inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-base font-medium text-paper transition-colors hover:bg-ink/85"
          >
            创建第一本相册
            <HugeiconsIcon icon={ArrowRight01FreeIcons} aria-hidden className="size-4" />
          </Link>
        }
      />
    );
  }

  const featured = albums.find((album) => album.featured) ?? albums[0]!;
  const active = albums.find((album) => album.id === selectedAlbumId) ?? featured;

  const switchAlbum = (albumId: string) => {
    setSelectedAlbumId(albumId);
    setFocusedMoment(null);
  };

  return (
    /* Fills the space under the sticky header, so the strip sits in the middle
       of the screen instead of clinging to the top. */
    <div className="motion-fade flex min-h-[calc(100dvh-9rem)] flex-col md:min-h-[calc(100dvh-10.25rem)]">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        {/* Album switcher: plain text, the current one only marked by state. */}
        <nav
          aria-label="切换相册"
          className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1.5"
        >
          {albums.map((album) => (
            <button
              key={album.id}
              type="button"
              onClick={() => switchAlbum(album.id)}
              aria-current={album.id === active.id ? "true" : undefined}
              className={cn(
                "text-[13px] transition-colors",
                album.id === active.id
                  ? "text-neutral-0"
                  : "text-neutral-450 hover:text-neutral-200",
              )}
            >
              {album.title}
            </button>
          ))}
        </nav>
        <Link
          to="/albums/new"
          className="border border-bone-a200 bg-neutral-800 transition-colors hover:border-neutral-450 hover:bg-neutral-700 inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] text-neutral-0"
        >
          <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
          新建相册
        </Link>
      </header>

      {/* The album opens as a filmstrip of its moments. The heading tracks the
          card currently under the centre of the strip. Keyed on the album so a
          switch replays the entrance — the strip already remounts for the new
          album, and the title must not animate per scrolled frame. */}
      <section
        key={active.id}
        aria-labelledby="featured-moment"
        className="motion-fade-fast flex flex-1 flex-col justify-center pt-10"
      >
        <div className="flex flex-col items-center text-center">
          <h1
            id="featured-moment"
            className="min-h-[1.15em] max-w-3xl text-3xl leading-[1.1] sm:text-4xl"
          >
            {active.momentCount === 0 ? "还没有瞬间。" : (focusedMoment?.title ?? "")}
          </h1>
          {focusedMoment && active.momentCount > 0 ? (
            <p className="mt-4 text-[11px] tracking-[0.06em] text-neutral-450">
              {formatEventDate(focusedMoment.eventDate)} ·{" "}
              {countLabel(focusedMoment.photoCount, "张照片")}
            </p>
          ) : null}
          <span aria-hidden className="mt-6 h-8 w-px bg-line" />
        </div>

        <MomentStrip
          key={active.id}
          albumId={active.id}
          onFocusMomentChange={setFocusedMoment}
        />

        <div className="flex flex-wrap items-center justify-center gap-3">
          {focusedMoment ? (
            <Link
              to={`/albums/${active.id}/moments/${focusedMoment.id}`}
              className="inline-flex items-center gap-2 rounded-full border border-line px-6 py-3 text-[13px] text-neutral-0 transition-colors hover:border-neutral-0 hover:bg-neutral-0 hover:text-neutral-1000"
            >
              查看瞬间
              <HugeiconsIcon
                icon={ArrowRight01FreeIcons}
                aria-hidden
                className="size-4"
              />
            </Link>
          ) : null}
          <Link
            to={`/albums/${active.id}/moments/new`}
            className="inline-flex items-center gap-2 rounded-full bg-neutral-0 px-6 py-3 text-[13px] font-medium text-neutral-1000 transition-colors hover:bg-neutral-200"
          >
            <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
            添加瞬间
          </Link>
        </div>
      </section>
    </div>
  );
}
