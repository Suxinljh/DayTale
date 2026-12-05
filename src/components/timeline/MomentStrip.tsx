import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Add01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { FadeImage } from "@/components/ui/fade-image";
import { Skeleton } from "@/components/ui/skeleton";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { api } from "@/services/api-client";
import { preloadImage } from "@/features/image-cache/core/preload-queue";
import { useImageCache } from "@/features/image-cache/react/image-cache-context";
import type { MomentSummary } from "@shared/types";

/**
 * Exponential distance falloff, in px. A card one `REACH` away keeps ~37% of
 * the full-size delta, so every frame further out is visibly smaller than the
 * one before it instead of all parking at the same size after a single step.
 */
const REACH = 2500;
/**
 * Size and opacity of a card far from the centre. The strip is a filmstrip, so
 * the frames either side should read as receding depth, not as equal peers.
 */
const MIN_SCALE = 0.58;
const MIN_OPACITY = 0.42;
/**
 * Must match `gap-3` on the scroller — the gutters are shortened by one gap.
 * Kept tight: the scale falloff already opens air between frames, so the
 * layout gutter only has to cover the seams between equally sized cards.
 */
const GAP = 12;
/** Shared card height; width comes from each cover's own ratio. */
const HEIGHT_CLASS = "[--moment-h:clamp(190px,33vh,400px)]";
/**
 * Escape the shell's `max-w-6xl` column: the strip runs the full width of the
 * viewport so the frames either side of the focus stay visible.
 */
const BLEED_CLASS = "mx-[calc(50%_-_50vw)]";

interface MomentStripProps {
  albumId: string;
  /** The card nearest the centre — the moment the page is currently "on". */
  onFocusMomentChange?: (moment: MomentSummary | null) => void;
}

/**
 * Filmstrip of the album's moments: one centred card at full size, neighbours
 * shrinking and fading with distance, snapping card by card.
 *
 * The strip is drag-scrollable with the mouse. Frames are not links — a click
 * only brings that moment to the centre, so a drag that ends on a frame never
 * navigates away; the page's own button opens the focused one.
 *
 * Each card keeps the cover's own aspect ratio at a shared height, so nothing
 * is cropped. Scale/opacity are written straight to the DOM from a scroll
 * listener instead of React state — the strip updates every frame while
 * scrolling, and a re-render per frame would stutter on long albums.
 */
export function MomentStrip({ albumId, onFocusMomentChange }: MomentStripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const startPadRef = useRef<HTMLSpanElement>(null);
  const endPadRef = useRef<HTMLSpanElement>(null);
  const focusedIndexRef = useRef(-1);
  const padSignatureRef = useRef("");
  const callbackRef = useRef(onFocusMomentChange);
  /** Mouse drag in progress; `moved` separates a drag from a plain click. */
  const dragRef = useRef<{ startX: number; startLeft: number; moved: boolean } | null>(
    null,
  );
  /** Until this timestamp, clicks are the tail of a drag, not a selection. */
  const suppressClickUntilRef = useRef(0);
  const snapTimerRef = useRef<number | undefined>(undefined);
  /** The opening scroll position is chosen once per album, not once per page. */
  const positionedRef = useRef(false);
  const hasNextPageRef = useRef(false);
  const loadNextPageRef = useRef<() => void>(() => undefined);
  const [isDragging, setIsDragging] = useState(false);
  const { accountId } = useImageCache();
  const warmTimerRef = useRef<number | undefined>(undefined);
  const newMomentHref = `/albums/${albumId}/moments/new`;

  const {
    data: timeline,
    isPending,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: queryKeys.albumTimeline(albumId),
    queryFn: ({ pageParam, signal }) =>
      api.albums.timeline(albumId, { cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const moments = useMemo(
    () => timeline?.pages.flatMap((page) => page.items),
    [timeline],
  );

  /**
   * Warms the frames either side of the focus. The strip is a filmstrip: the
   * only moment the user is likely to look at next is one arrow away, so the
   * window stays small instead of preloading the album.
   *
   * Off-screen frames hold nothing on their own — the visibility gate only lets
   * a frame start loading once it is within 600px of the viewport, roughly one
   * and a half cards. Three each side reaches past that margin so a drag never
   * lands on an empty frame; the short delay still lets the centred card win
   * the bandwidth it was going to get anyway.
   */
  const warmNeighbours = useCallback(
    (center: number) => {
      window.clearTimeout(warmTimerRef.current);
      warmTimerRef.current = window.setTimeout(() => {
        for (let offset = -3; offset <= 3; offset += 1) {
          const moment = moments?.[center + offset];
          if (moment) preloadImage(accountId, moment.coverUrl);
        }
      }, 100);
    },
    [moments, accountId],
  );

  useEffect(() => {
    callbackRef.current = onFocusMomentChange;
  }, [onFocusMomentChange]);

  useEffect(() => {
    hasNextPageRef.current = Boolean(hasNextPage);
    loadNextPageRef.current = () => {
      if (!isFetchingNextPage) void fetchNextPage();
    };
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  /** Half-width gutters so the first and last card can both reach the centre. */
  const measurePads = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const first = cardsRef.current[0];
    const last = cardsRef.current[cardsRef.current.length - 1];
    const half = scroller.getBoundingClientRect().width / 2;
    const startWidth = first ? Math.max(0, half - first.offsetWidth / 2 - GAP) : 0;
    const endWidth = last ? Math.max(0, half - last.offsetWidth / 2 - GAP) : 0;
    const signature = `${Math.round(half)}:${startWidth}:${endWidth}`;
    if (signature === padSignatureRef.current) return;
    padSignatureRef.current = signature;

    if (startPadRef.current) startPadRef.current.style.width = `${startWidth}px`;
    if (endPadRef.current) endPadRef.current.style.width = `${endWidth}px`;
  }, []);

  const layout = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const view = scroller.getBoundingClientRect();
    const middle = view.left + view.width / 2;

    let closest = -1;
    let closestDistance = Number.POSITIVE_INFINITY;

    cardsRef.current.forEach((card, index) => {
      if (!card) return;
      // Untransformed centre: `scale`/`translate` never move layout, so the
      // distance below stays stable while a card is being resized.
      const centre =
        view.left + card.offsetLeft - scroller.scrollLeft + card.offsetWidth / 2;
      const offset = Math.abs(centre - middle);
      // Exponential, not clamped: the decay keeps going past the neighbours, so
      // the third and fourth frames are still smaller than the second.
      const near = Math.exp(-offset / REACH);
      const scale = MIN_SCALE + (1 - MIN_SCALE) * near;

      card.style.scale = scale.toFixed(3);
      // Expressed as a pull toward the focus instead of a transform-origin flip:
      // shrinking around the centre would open half the shrink as air on both
      // sides, so the gap beside the focus card would keep growing with every
      // frame. Pulling by exactly that half keeps the inner gutters at GAP.
      const pull = ((1 - scale) * card.offsetWidth) / 2;
      card.style.translate = `${(centre < middle ? pull : -pull).toFixed(1)}px`;
      card.style.opacity = (MIN_OPACITY + (1 - MIN_OPACITY) * near).toFixed(3);
      // The centred card catches the light, as the "current" frame does.
      card.style.borderColor = `rgb(255 255 255 / ${(0.1 + 0.48 * near).toFixed(3)})`;

      if (offset < closestDistance) {
        closestDistance = offset;
        closest = index;
      }
    });

    if (closest !== focusedIndexRef.current) {
      focusedIndexRef.current = closest;
      callbackRef.current?.(closest >= 0 ? (moments?.[closest] ?? null) : null);
      if (closest >= 0) warmNeighbours(closest);
    }
  }, [moments, warmNeighbours]);

  /** Bring one frame to the centre — a click selects, it never navigates. */
  const centreCard = useCallback((index: number) => {
    const scroller = scrollerRef.current;
    const card = cardsRef.current[index];
    if (!scroller || !card) return;

    // Layout target, not the painted rect: a pulled card's painted centre is
    // already offset, and scrolling to that would leave it short of centre.
    scroller.scrollTo({
      left: card.offsetLeft + card.offsetWidth / 2 - scroller.clientWidth / 2,
      behavior: "smooth",
    });
  }, []);

  const restoreSnap = useCallback(() => {
    window.clearTimeout(snapTimerRef.current);
    snapTimerRef.current = undefined;
    if (scrollerRef.current) scrollerRef.current.style.scrollSnapType = "";
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Touch already scrolls natively; only the mouse needs help.
    if (event.button !== 0 || event.pointerType === "touch") return;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    dragRef.current = {
      startX: event.clientX,
      startLeft: scroller.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const scroller = scrollerRef.current;
    if (!drag || !scroller) return;

    const delta = event.clientX - drag.startX;
    if (!drag.moved) {
      // A few pixels of slack keeps a jittery click from becoming a drag.
      if (Math.abs(delta) < 4) return;
      drag.moved = true;
      setIsDragging(true);
      // Snap would fight every dragged frame, so hand control over until release.
      scroller.style.scrollSnapType = "none";
      scroller.setPointerCapture(event.pointerId);
    }

    scroller.scrollLeft = drag.startLeft - delta;
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag?.moved) return;

    const scroller = scrollerRef.current;
    if (scroller) {
      if (scroller.hasPointerCapture(event.pointerId)) {
        scroller.releasePointerCapture(event.pointerId);
      }

      // Settle on whichever frame ended up nearest the centre.
      const view = scroller.getBoundingClientRect();
      const middle = view.left + view.width / 2;
      const scrollLeft = scroller.scrollLeft;
      let nearest = 0;
      let best = Number.POSITIVE_INFINITY;
      cardsRef.current.forEach((card, index) => {
        if (!card) return;
        const centre = view.left + card.offsetLeft - scrollLeft + card.offsetWidth / 2;
        const offset = Math.abs(centre - middle);
        if (offset < best) {
          best = offset;
          nearest = index;
        }
      });
      centreCard(nearest);
      // Fallback for browsers without `scrollend`.
      snapTimerRef.current = window.setTimeout(restoreSnap, 500);
    }

    setIsDragging(false);
    // The click that follows a drag must not also re-centre a frame. Time-boxed
    // rather than cleared on the next click: a captured drag may fire none.
    suppressClickUntilRef.current = performance.now() + 250;
  };

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
      // Pull the next page in before the strip reaches its last frame, so the
      // visitor never scrolls into empty space.
      if (
        hasNextPageRef.current &&
        scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 600
      ) {
        loadNextPageRef.current();
      }
    };
    const onScrollEnd = () => {
      onScroll();
      if (snapTimerRef.current !== undefined) restoreSnap();
    };
    // Re-measure only on resize: reading offsetWidth on every scroll frame
    // would force a layout pass mid-scroll.
    const onResize = () => {
      measurePads();
      onScroll();
    };

    measurePads();

    // Start mid-strip, so the album reads as a strip with frames either side.
    // Only once: appending a page must not yank the scroll position back.
    if (!positionedRef.current) {
      const count = moments?.length ?? 0;
      const start = cardsRef.current[Math.floor((count - 1) / 2)];
      if (start) {
        scroller.scrollLeft +=
          start.offsetLeft + start.offsetWidth / 2 - scroller.clientWidth / 2;
      }
      positionedRef.current = true;
    }

    layout();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(snapTimerRef.current);
      window.clearTimeout(warmTimerRef.current);
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("resize", onResize);
    };
  }, [layout, measurePads, moments, restoreSnap]);

  if (isPending) {
    return (
      <div
        className={cn(
          "flex items-center justify-center py-10",
          HEIGHT_CLASS,
          BLEED_CLASS,
        )}
      >
        <Skeleton
          className="h-[var(--moment-h)] aspect-[3/4] rounded-[24px]"
          style={{ "--skeleton-radius": "24px" } as CSSProperties}
        />
      </div>
    );
  }

  if (!moments || moments.length === 0) {
    return (
      <div
        className={cn("flex items-center justify-center py-8", HEIGHT_CLASS, BLEED_CLASS)}
      >
        <Link
          to={newMomentHref}
          className="flex h-[var(--moment-h)] aspect-[3/4] flex-col items-center justify-center gap-3 rounded-[24px] border border-dashed border-line text-neutral-450 transition-colors hover:border-neutral-0 hover:text-neutral-0"
        >
          <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-5" />
          <span className="text-[12px]">添加第一个瞬间</span>
        </Link>
      </div>
    );
  }

  return (
    <div className={cn("relative", HEIGHT_CLASS, BLEED_CLASS)}>
      <div
        ref={scrollerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cn(
          "scrollbar-none flex snap-x snap-mandatory items-center gap-3 overflow-x-auto py-6",
          isDragging ? "cursor-grabbing select-none" : "cursor-grab",
        )}
        style={{
          // Dissolve the half-cards at the edges instead of slicing them.
          maskImage:
            "linear-gradient(to right, transparent, #000 80px, #000 calc(100% - 80px), transparent)",
        }}
      >
        {/* Gutters let the first and last card reach the centre. */}
        <span ref={startPadRef} aria-hidden className="shrink-0" />
        {moments.map((moment, index) => (
          <button
            key={moment.id}
            type="button"
            ref={(node) => {
              cardsRef.current[index] = node;
            }}
            onClick={() => {
              if (performance.now() < suppressClickUntilRef.current) return;
              centreCard(index);
            }}
            className="h-[var(--moment-h)] shrink-0 snap-center overflow-hidden rounded-[24px] border bg-neutral-900 p-0 transition-colors"
            style={{
              // No cropping: width follows the cover's own aspect ratio.
              aspectRatio: `${moment.coverWidth ?? 4} / ${moment.coverHeight ?? 3}`,
              willChange: "scale, translate, opacity",
            }}
          >
            {moment.coverUrl ? (
              <FadeImage
                src={moment.coverUrl}
                alt={`${moment.title} 封面`}
                loading="lazy"
                decoding="async"
                draggable={false}
                onContextMenu={(event) => event.preventDefault()}
                className="h-full w-full select-none object-cover [-webkit-touch-callout:none]"
              />
            ) : (
              <span aria-hidden className="block h-full w-full bg-neutral-900" />
            )}
            <span className="sr-only">{moment.title}</span>
          </button>
        ))}
        <span ref={endPadRef} aria-hidden className="shrink-0" />
      </div>
    </div>
  );
}
