import { useRef, type WheelEvent } from "react";
import { ArrowRight01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { MomentCard } from "@/components/timeline/MomentCard";
import type { MomentSummary } from "@shared/types";

/**
 * Horizontal, chronological timeline. Wheel is translated to horizontal scroll
 * on desktop; touch devices keep native swipe behaviour.
 */
export function Timeline({
  moments,
  albumId,
  hasMore = false,
  onLoadMore,
}: {
  moments: MomentSummary[];
  albumId: string;
  hasMore?: boolean;
  onLoadMore?: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    if (!scroller || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

    scroller.scrollLeft += event.deltaY;
    event.preventDefault();
  };

  /** Appending the next page before the strip runs out keeps it scrollable. */
  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller || !hasMore) return;
    if (scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 480) {
      onLoadMore?.();
    }
  };

  const scrollToLatest = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTo({ left: scroller.scrollWidth, behavior: "smooth" });
  };

  return (
    <section aria-label="相册时间线" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[11px] text-neutral-450">
          {moments.length} 个瞬间 · 从最早开始
        </p>
        <button
          type="button"
          onClick={scrollToLatest}
          className="inline-flex items-center gap-1.5 text-[11px] text-neutral-450 transition-colors hover:text-neutral-0"
        >
          跳到最新
          <HugeiconsIcon icon={ArrowRight01FreeIcons} aria-hidden className="size-3.5" />
        </button>
      </div>

      <div
        ref={scrollerRef}
        onWheel={handleWheel}
        onScroll={handleScroll}
        className="scrollbar-none relative overflow-x-auto pb-4"
        tabIndex={0}
        aria-label="可横向滚动的瞬间时间线"
      >
        <div className="relative min-w-max">
          <div className="absolute inset-x-0 top-0.5 h-px bg-line" aria-hidden />
          <ul className="flex gap-8 pt-8 sm:gap-10">
            {moments.map((moment) => (
              <li key={moment.id} className="relative">
                <span
                  aria-hidden
                  className="absolute -top-6 left-0 size-2 rounded-full bg-accent"
                />
                <MomentCard moment={moment} albumId={albumId} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
