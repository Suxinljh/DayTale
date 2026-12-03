import { useRef, type WheelEvent } from "react";
import { ArrowRight } from "lucide-react";

import { MomentCard } from "@/components/timeline/MomentCard";
import type { MomentSummary } from "@shared/types";

/**
 * Horizontal, chronological timeline. Wheel is translated to horizontal scroll
 * on desktop; touch devices keep native swipe behaviour.
 */
export function Timeline({
  moments,
  albumId,
}: {
  moments: MomentSummary[];
  albumId: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    if (!scroller || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

    scroller.scrollLeft += event.deltaY;
    event.preventDefault();
  };

  const scrollToLatest = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTo({ left: scroller.scrollWidth, behavior: "smooth" });
  };

  return (
    <section aria-label="Album timeline" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-muted">
          {moments.length} moment{moments.length === 1 ? "" : "s"} · earliest first
        </p>
        <button
          type="button"
          onClick={scrollToLatest}
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          Go to latest
          <ArrowRight aria-hidden className="size-3.5" />
        </button>
      </div>

      <div
        ref={scrollerRef}
        onWheel={handleWheel}
        className="scrollbar-none relative overflow-x-auto pb-4"
        tabIndex={0}
        aria-label="Scrollable timeline of moments"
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
