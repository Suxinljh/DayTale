import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Add01FreeIcons,
  ArrowRight01FreeIcons,
  ViewFreeIcons,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";

import { MomentStrip } from "@/components/timeline/MomentStrip";
import {
  INSERT_CLOSE_MS,
  INSERT_EASE,
  INSERT_OPEN_MS,
  type InsertPhase,
} from "@/components/timeline/insertion";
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

  /**
   * Insert-a-moment choreography (Animation-PRD §12). The page owns the phase
   * and the flying clone of the add button; the strip owns the dashed box and
   * the card make-way. The clone is a fixed-position FLIP stand-in: it takes
   * off from the bar button's rect, lands on the strip's add tile, and rewinds
   * from its current pose on cancel — CSS transitions retarget mid-flight.
   */
  const [insertPhase, setInsertPhase] = useState<InsertPhase>("idle");
  const [insertTarget, setInsertTarget] = useState<{
    left: number;
    top: number;
    size: number;
  } | null>(null);
  const insertStartRef = useRef<{ left: number; top: number; size: number } | null>(null);
  const addBtnRef = useRef<HTMLButtonElement>(null);
  const cloneRef = useRef<HTMLDivElement>(null);

  const cancelInsert = useCallback(() => {
    setInsertPhase((phase) =>
      phase === "opening" || phase === "open" ? "closing" : phase,
    );
  }, []);

  const handleInsertTileRect = useCallback((rect: DOMRect) => {
    setInsertTarget({ left: rect.left, top: rect.top, size: rect.width });
  }, []);

  // Takeoff: commit the clone at the button's rect, then fly to the tile.
  useLayoutEffect(() => {
    if (insertPhase !== "opening" || !insertTarget) return;
    const clone = cloneRef.current;
    const start = insertStartRef.current;
    if (!clone || !start) return;
    const dx = insertTarget.left - start.left;
    const dy = insertTarget.top - start.top;
    const scale = insertTarget.size / start.size;
    clone.style.transition = "none";
    clone.style.transform = "none";
    void clone.offsetHeight; // commit the start pose so the transition has a from
    clone.style.transition = `transform ${INSERT_OPEN_MS}ms ${INSERT_EASE}`;
    clone.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  }, [insertPhase, insertTarget]);

  // Rewind: freeze the clone's current (possibly mid-flight) pose, then return.
  useLayoutEffect(() => {
    if (insertPhase !== "closing") return;
    const clone = cloneRef.current;
    if (!clone) return;
    const current = getComputedStyle(clone).transform;
    clone.style.transition = "none";
    clone.style.transform = current;
    void clone.offsetHeight;
    clone.style.transition = `transform ${INSERT_CLOSE_MS}ms ${INSERT_EASE}`;
    clone.style.transform = "none";
  }, [insertPhase]);

  // Phase clocks: opening settles into open; closing unmounts everything.
  useEffect(() => {
    if (insertPhase === "opening") {
      const timer = window.setTimeout(() => setInsertPhase("open"), INSERT_OPEN_MS + 40);
      return () => window.clearTimeout(timer);
    }
    if (insertPhase === "closing") {
      const timer = window.setTimeout(() => {
        setInsertPhase("idle");
        setInsertTarget(null);
        insertStartRef.current = null;
      }, INSERT_CLOSE_MS + 40);
      return () => window.clearTimeout(timer);
    }
  }, [insertPhase]);

  // Click outside the box, Escape, or a resize cancels the insertion. The
  // opening click itself is already dispatched before these listeners attach.
  useEffect(() => {
    if (insertPhase !== "opening" && insertPhase !== "open") return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.("[data-insertion-box]")) return;
      cancelInsert();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelInsert();
    };
    const onResize = () => cancelInsert();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [insertPhase, cancelInsert]);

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
    // An album switch remounts the strip — drop any insertion in flight.
    setInsertPhase("idle");
    setInsertTarget(null);
    insertStartRef.current = null;
  };

  const startInsert = () => {
    if (insertPhase !== "idle" || !focusedMoment) return;
    const button = addBtnRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    insertStartRef.current = { left: rect.left, top: rect.top, size: rect.width };
    setInsertTarget(null);
    // Reduced motion: no flight, the box just appears with its tile.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setInsertPhase("open");
      return;
    }
    setInsertPhase("opening");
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
          insertPhase={insertPhase}
          onInsertTileRect={handleInsertTileRect}
        />

        <div className="flex flex-wrap items-center justify-center gap-2">
          {focusedMoment ? (
            <Link
              to={`/albums/${active.id}/moments/${focusedMoment.id}`}
              aria-label={`查看「${focusedMoment.title}」`}
              title="查看瞬间"
              className="inline-grid size-10 place-items-center rounded-xl bg-neutral-800 text-neutral-0 transition-colors hover:bg-neutral-700"
            >
              <HugeiconsIcon icon={ViewFreeIcons} aria-hidden className="size-4" />
            </Link>
          ) : null}
          {focusedMoment ? (
            <button
              ref={addBtnRef}
              type="button"
              onClick={startInsert}
              aria-label="添加瞬间"
              title="添加瞬间"
              className={cn(
                "inline-grid size-10 place-items-center rounded-xl bg-neutral-800 text-neutral-0 transition-colors hover:bg-neutral-700",
                // The clone has taken off — keep the slot, hide the source.
                insertPhase !== "idle" && "pointer-events-none opacity-0",
              )}
            >
              <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
            </button>
          ) : (
            <Link
              to={`/albums/${active.id}/moments/new`}
              aria-label="添加瞬间"
              title="添加瞬间"
              className="inline-grid size-10 place-items-center rounded-xl bg-neutral-800 text-neutral-0 transition-colors hover:bg-neutral-700"
            >
              <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
            </Link>
          )}
        </div>
      </section>

      {/* Flying stand-in for the add button. Mounts for the whole insertion
          (it IS the landed tile while open) and rewinds on cancel. */}
      {insertPhase !== "idle" &&
      insertStartRef.current &&
      (insertTarget || insertPhase === "opening") ? (
        <div
          ref={cloneRef}
          aria-hidden
          className="pointer-events-none fixed z-50 grid place-items-center rounded-xl bg-neutral-800 text-neutral-0"
          style={{
            left: insertStartRef.current.left,
            top: insertStartRef.current.top,
            width: insertStartRef.current.size,
            height: insertStartRef.current.size,
            transformOrigin: "top left",
          }}
        >
          <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-4" />
        </div>
      ) : null}
    </div>
  );
}
