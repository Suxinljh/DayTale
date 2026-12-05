import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { stripFrame } from "@/components/timeline/strip-metrics";
import { FadeImage } from "@/components/ui/fade-image";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";
import { preloadImage } from "@/features/image-cache/core/preload-queue";
import { useImageCache } from "@/features/image-cache/react/image-cache-context";
import type { AssetView } from "@shared/types";

/** Must match `gap-3` on the scroller — the gutters are shortened by one gap. */
const GAP = 12;
/** Shared frame height; width comes from each photo's own ratio. */
const HEIGHT_CLASS = "[--photo-h:clamp(200px,40vh,460px)]";
/** Start fetching the next page this far before the last frame is reached. */
const LOAD_MORE_DISTANCE = 600;

interface PhotoStripProps {
  assets: AssetView[];
  onOpen: (index: number) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

/**
 * The same filmstrip the album's moments get, one scale down: one photo at
 * full size in the middle, neighbours shrinking and fading with distance,
 * snapping frame by frame. Drag with the mouse, swipe on touch, arrows when the
 * strip has focus.
 *
 * A click opens the photo rather than re-centring it — this is a gallery, and
 * the grid one toggle away behaves that way too. Clicks that are really the
 * tail of a drag are swallowed, so dragging never opens anything.
 */
export function PhotoStrip({
  assets,
  onOpen,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: PhotoStripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const startPadRef = useRef<HTMLSpanElement>(null);
  const endPadRef = useRef<HTMLSpanElement>(null);
  const focusedIndexRef = useRef(0);
  const padSignatureRef = useRef("");
  /** Mouse drag in progress; `moved` separates a drag from a plain click. */
  const dragRef = useRef<{ startX: number; startLeft: number; moved: boolean } | null>(
    null,
  );
  /** Until this timestamp, clicks are the tail of a drag, not an open. */
  const suppressClickUntilRef = useRef(0);
  const snapTimerRef = useRef<number | undefined>(undefined);
  const warmTimerRef = useRef<number | undefined>(undefined);
  const loadMoreRef = useRef<() => void>(() => undefined);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const { accountId } = useImageCache();

  useEffect(() => {
    loadMoreRef.current = () => {
      if (hasMore && !loadingMore) onLoadMore?.();
    };
  }, [hasMore, loadingMore, onLoadMore]);

  /**
   * Only the neighbours can be reached in one gesture, so only they are worth
   * warming. The short delay lets the centred frame take the bandwidth it was
   * going to get anyway.
   */
  const warmNeighbours = useCallback(
    (center: number) => {
      window.clearTimeout(warmTimerRef.current);
      warmTimerRef.current = window.setTimeout(() => {
        for (let offset = -2; offset <= 2; offset += 1) {
          const asset = assets[center + offset];
          if (asset) preloadImage(accountId, asset.thumbnailUrl ?? asset.originalUrl);
        }
      }, 100);
    },
    [assets, accountId],
  );

  /** Half-width gutters so the first and last frame can both reach the centre. */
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
      // distance below stays stable while a frame is being resized.
      const centre =
        view.left + card.offsetLeft - scroller.scrollLeft + card.offsetWidth / 2;
      const distance = Math.abs(centre - middle);
      const frame = stripFrame(card, distance, centre < middle);

      card.style.scale = frame.scale.toFixed(3);
      card.style.translate = `${frame.translate.toFixed(1)}px`;
      card.style.opacity = frame.opacity.toFixed(3);
      card.style.borderColor = `rgb(255 255 255 / ${frame.borderAlpha.toFixed(3)})`;

      if (distance < closestDistance) {
        closestDistance = distance;
        closest = index;
      }
    });

    if (closest >= 0 && closest !== focusedIndexRef.current) {
      focusedIndexRef.current = closest;
      setFocusedIndex(closest);
      warmNeighbours(closest);
    }
  }, [warmNeighbours]);

  /** Bring one frame to the centre — used by the keyboard and after a drag. */
  const centreCard = useCallback((index: number) => {
    const scroller = scrollerRef.current;
    const card = cardsRef.current[index];
    if (!scroller || !card) return;

    // Layout target, not the painted rect: a pulled frame's painted centre is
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
    // The click that follows a drag must not also open a photo. Time-boxed
    // rather than cleared on the next click: a captured drag may fire none.
    suppressClickUntilRef.current = performance.now() + 250;
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = Math.min(
      Math.max(focusedIndexRef.current + step, 0),
      cardsRef.current.length - 1,
    );
    centreCard(next);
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
        scroller.scrollLeft + scroller.clientWidth >=
        scroller.scrollWidth - LOAD_MORE_DISTANCE
      ) {
        loadMoreRef.current();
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
  }, [layout, measurePads, restoreSnap]);

  const focused = assets[focusedIndex] ?? assets[0];

  return (
    <div className={cn("relative", HEIGHT_CLASS)}>
      <div
        ref={scrollerRef}
        role="region"
        aria-label="照片时间线"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKeyDown}
        className={cn(
          "scrollbar-none flex snap-x snap-mandatory items-center gap-3 overflow-x-auto py-6 outline-none",
          isDragging ? "cursor-grabbing select-none" : "cursor-grab",
        )}
        style={{
          // Dissolve the half-frames at the edges instead of slicing them.
          maskImage:
            "linear-gradient(to right, transparent, #000 80px, #000 calc(100% - 80px), transparent)",
        }}
      >
        {/* Gutters let the first and last frame reach the centre. */}
        <span ref={startPadRef} aria-hidden className="shrink-0" />
        {assets.map((asset, index) => (
          <button
            key={asset.id}
            type="button"
            ref={(node) => {
              cardsRef.current[index] = node;
            }}
            onClick={() => {
              if (performance.now() < suppressClickUntilRef.current) return;
              onOpen(index);
            }}
            className="h-[var(--photo-h)] shrink-0 snap-center overflow-hidden rounded-[24px] border bg-neutral-900 p-0 transition-colors"
            style={{
              // No cropping: width follows the photo's own aspect ratio.
              aspectRatio: `${asset.width ?? 3} / ${asset.height ?? 2}`,
              willChange: "scale, translate, opacity",
            }}
          >
            <FadeImage
              src={asset.thumbnailUrl ?? asset.originalUrl ?? undefined}
              alt={asset.filename}
              width={asset.width ?? undefined}
              height={asset.height ?? undefined}
              loading="lazy"
              decoding="async"
              placeholder="spinner"
              draggable={false}
              onContextMenu={(event) => event.preventDefault()}
              className="h-full w-full select-none object-cover [-webkit-touch-callout:none]"
            />
            <span className="sr-only">{asset.filename}</span>
          </button>
        ))}
        <span ref={endPadRef} aria-hidden className="shrink-0" />
      </div>

      {/* The caption tracks the centred frame, so the strip always names what
          it is showing — a photo alone says nothing about which one it is. */}
      {focused ? (
        <p className="mt-1 flex min-h-4 items-baseline justify-center gap-2 px-4 text-[11px] text-neutral-450">
          <span className="max-w-[50%] truncate text-neutral-200">
            {focused.filename}
          </span>
          <span aria-hidden>·</span>
          <span>{formatBytes(focused.size)}</span>
          <span aria-hidden>·</span>
          <span>
            {Math.min(focusedIndex, assets.length - 1) + 1} / {assets.length}
            {hasMore ? "+" : ""}
          </span>
        </p>
      ) : null}
    </div>
  );
}
