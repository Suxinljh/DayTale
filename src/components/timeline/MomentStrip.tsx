import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Add01FreeIcons, Image01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { FadeImage } from "@/components/ui/fade-image";
import { Skeleton } from "@/components/ui/skeleton";
import { stripFrame } from "@/components/timeline/strip-metrics";
import {
  INSERT_CLOSE_MS,
  INSERT_EASE,
  INSERT_EXPAND_MS,
  INSERT_OPEN_MS,
  INSERT_SEED,
  insertionGeometry,
  type InsertionGeometry,
  type InsertPhase,
} from "@/components/timeline/insertion";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { api } from "@/services/api-client";
import { preloadImage } from "@/features/image-cache/core/preload-queue";
import { useImageCache } from "@/features/image-cache/react/image-cache-context";
import type { MomentSummary } from "@shared/types";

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
  /** Insert-a-moment choreography phase, owned by the page (Animation-PRD §12). */
  insertPhase?: InsertPhase;
  /** Reports the landed add-tile's viewport rect so the page can fly its clone. */
  onInsertTileRect?: (rect: DOMRect) => void;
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
export function MomentStrip({
  albumId,
  onFocusMomentChange,
  insertPhase = "idle",
  onInsertTileRect,
}: MomentStripProps) {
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

  /**
   * Insertion overlay state. `insertRef` is read by `layout()` on every scroll
   * frame, so the make-way offset lives in a ref, not React state. The anchor
   * is frozen at open time — the strip is locked while the box is up.
   */
  const insertRef = useRef<{ active: boolean; anchor: number; shift: number }>({
    active: false,
    anchor: -1,
    shift: 0,
  });
  const handledPhaseRef = useRef<InsertPhase>("idle");
  const overlayRef = useRef<HTMLDivElement>(null);
  const tileRef = useRef<HTMLSpanElement>(null);
  const tileRectCallbackRef = useRef(onInsertTileRect);
  const [insertGeo, setInsertGeo] = useState<InsertionGeometry | null>(null);
  const [insertExpanded, setInsertExpanded] = useState(false);
  const [insertSeed, setInsertSeed] = useState<{ left: number; top: number } | null>(
    null,
  );

  useEffect(() => {
    tileRectCallbackRef.current = onInsertTileRect;
  }, [onInsertTileRect]);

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
      const frame = stripFrame(card, offset, centre < middle);

      // Insertion make-way: cards up to the anchor slide left, later cards
      // slide right, opening a slot on the boundary after the focused card.
      const ins = insertRef.current;
      const makeWay = ins.active ? (index <= ins.anchor ? -ins.shift : ins.shift) : 0;

      card.style.scale = frame.scale.toFixed(3);
      card.style.translate = `${(frame.translate + makeWay).toFixed(1)}px`;
      card.style.opacity = frame.opacity.toFixed(3);
      // The centred card catches the light, as the "current" frame does.
      card.style.borderColor = `rgb(255 255 255 / ${frame.borderAlpha.toFixed(3)})`;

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
    // The strip is locked while the insertion box is up.
    if (insertRef.current.active) return;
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

  /**
   * Phase-driven insertion choreography. Runs once per phase change (the
   * `layout` dependency changes identity when pages append — the ref guard
   * keeps a mid-flight insertion from restarting). Opening locks the strip
   * and slides the cards apart; closing rewinds from whatever pose the
   * transitions currently hold, so a cancel mid-open stays smooth.
   */
  const insertTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (handledPhaseRef.current === insertPhase) return;
    handledPhaseRef.current = insertPhase;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.clearTimeout(insertTimerRef.current);

    const setCardTransitions = (ms: number) => {
      cardsRef.current.forEach((card) => {
        if (card) {
          card.style.transition = reduce ? "none" : `translate ${ms}ms ${INSERT_EASE}`;
        }
      });
    };
    const clearCardTransitions = () => {
      cardsRef.current.forEach((card) => {
        if (card) card.style.transition = "";
      });
    };

    if (
      insertPhase === "opening" ||
      (insertPhase === "open" && !insertRef.current.active)
    ) {
      const anchor = focusedIndexRef.current;
      const card = cardsRef.current[anchor];
      if (!card) return;
      const geo = insertionGeometry({
        cardOffsetLeft: card.offsetLeft,
        cardWidth: card.offsetWidth,
        scrollLeft: scroller.scrollLeft,
        scrollerHeight: scroller.clientHeight,
        cardHeight: card.offsetHeight,
        gap: GAP,
      });
      insertRef.current = { active: true, anchor, shift: geo.shift };
      // Lock the strip: no drag, no wheel, no snap fights while the box is up.
      scroller.style.overflowX = "hidden";
      scroller.style.scrollSnapType = "none";
      setInsertGeo(geo);
      setInsertExpanded(false);
      setInsertSeed(null);
      setCardTransitions(INSERT_OPEN_MS);
      layout();
      insertTimerRef.current = window.setTimeout(
        clearCardTransitions,
        INSERT_OPEN_MS + 60,
      );
    } else if (insertPhase === "closing") {
      insertRef.current = { ...insertRef.current, shift: 0 };
      setInsertExpanded(false);
      setCardTransitions(INSERT_CLOSE_MS);
      layout();
      insertTimerRef.current = window.setTimeout(
        clearCardTransitions,
        INSERT_CLOSE_MS + 60,
      );
    } else if (insertPhase === "idle") {
      insertRef.current = { active: false, anchor: -1, shift: 0 };
      setInsertGeo(null);
      setInsertSeed(null);
      setInsertExpanded(false);
      scroller.style.overflowX = "";
      restoreSnap();
      clearCardTransitions();
      layout();
    }
  }, [insertPhase, layout, restoreSnap]);

  useEffect(() => () => window.clearTimeout(insertTimerRef.current), []);

  /**
   * With the overlay laid out at its final rect, measure the add tile: the
   * page flies its button clone to that rect, and the dashed border seeds
   * around it before growing to the full box. All before paint — no flash.
   */
  useLayoutEffect(() => {
    if (!insertGeo) return;
    const overlay = overlayRef.current;
    const tile = tileRef.current;
    if (!overlay || !tile) return;
    const overlayRect = overlay.getBoundingClientRect();
    const tileRect = tile.getBoundingClientRect();
    setInsertSeed({
      left: tileRect.left - overlayRect.left + tileRect.width / 2 - INSERT_SEED / 2,
      top: tileRect.top - overlayRect.top + tileRect.height / 2 - INSERT_SEED / 2,
    });
    tileRectCallbackRef.current?.(tileRect);
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setInsertExpanded(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [insertGeo]);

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
              if (insertRef.current.active) return;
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

      {/* Insert-a-moment slot (Animation-PRD §12). The overlay sits at its
          final rect from the start so the tile can be measured; the dashed
          border grows from a seed around the tile, content fades in after.
          The whole box is the click target — the tile and placeholder inside
          are decoration, not separate buttons. */}
      {insertGeo && insertPhase !== "idle" ? (
        <div
          ref={overlayRef}
          data-insertion-box
          data-expanded={insertExpanded}
          className="absolute z-10"
          style={{
            left: insertGeo.boxLeft,
            top: insertGeo.boxTop,
            width: insertGeo.boxWidth,
            height: insertGeo.boxHeight,
          }}
        >
          <Link
            to={newMomentHref}
            aria-label="添加瞬间"
            className="group absolute inset-0 block rounded-[24px] transition-colors hover:bg-neutral-0/[0.03]"
          >
            <span
              aria-hidden
              className="insertion-frame pointer-events-none absolute text-neutral-600 group-hover:text-neutral-450"
              style={
                {
                  "--insert-dur": `${insertExpanded ? INSERT_EXPAND_MS : INSERT_CLOSE_MS}ms`,
                  ...(insertExpanded
                    ? { left: 0, top: 0, width: "100%", height: "100%" }
                    : insertSeed
                      ? {
                          left: insertSeed.left,
                          top: insertSeed.top,
                          width: INSERT_SEED,
                          height: INSERT_SEED,
                        }
                      : { left: 0, top: 0, width: "100%", height: "100%", opacity: 0 }),
                } as CSSProperties & Record<"--insert-dur", string>
              }
            >
              <svg aria-hidden className="h-full w-full overflow-visible">
                <rect
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  rx="23"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeDasharray="3 5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </Link>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-5">
            <span className="flex h-full flex-col items-center justify-between py-7">
              <span
                aria-hidden
                className="insertion-item insertion-item-1 grid size-14 place-items-center rounded-2xl bg-neutral-800 text-neutral-450"
              >
                <HugeiconsIcon icon={Image01FreeIcons} aria-hidden className="size-6" />
              </span>
              <span
                ref={tileRef}
                aria-hidden
                className="insertion-tile grid size-12 place-items-center rounded-xl bg-neutral-800 text-neutral-0"
              >
                <HugeiconsIcon icon={Add01FreeIcons} aria-hidden className="size-5" />
              </span>
            </span>
            <span
              aria-hidden
              className="insertion-item insertion-item-2 font-display text-[15px] leading-[1.8] text-neutral-450"
            >
              在此
              <br />
              添加
              <br />
              瞬间
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
