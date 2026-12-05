import type { CSSProperties } from "react";

import { FadeImage } from "@/components/ui/fade-image";
import { cn } from "@/lib/utils";

/**
 * Permanent stand-ins for the stacked cover. An album always has a moment and a
 * moment always has a photo once published, so these only back the edges: an
 * album created a minute ago, or a moment whose first photos were just removed.
 */
const FALLBACK_COVERS = [
  "https://cdn.luckysuxin.top/example-cover-1.webp",
  "https://cdn.luckysuxin.top/example-cover-2.webp",
  "https://cdn.luckysuxin.top/example-cover-3.webp",
];

interface CoverStackProps {
  /** Photo URLs in order — first one sits in front, the next two peek out behind. */
  images?: string[];
  alt: string;
  className?: string;
  /** Tailwind aspect ratio utility, e.g. `aspect-[4/3]`. */
  ratioClassName?: string;
  /** Inline style for the frame — used when the ratio is computed per image. */
  style?: CSSProperties;
  /**
   * Suppress the browser's own image gestures (drag ghost, long-press save,
   * context menu) so an enclosing frame can handle them instead.
   */
  lockGestures?: boolean;
}

const SLOTS = [
  // Left and right sit behind, a touch lower and turned away from the centre.
  // Hovering fans them outwards; the sizes leave room to travel.
  "left-[9%] top-[56%] z-0 aspect-square w-[36%] -translate-y-1/2 -rotate-[7deg] group-hover/cover:-translate-x-[8%]",
  "right-[9%] top-[56%] z-0 aspect-square w-[36%] -translate-y-1/2 rotate-[7deg] group-hover/cover:translate-x-[8%]",
  // The front photo is the largest and carries the alt text.
  "left-1/2 top-1/2 z-10 aspect-square w-[46%] -translate-x-1/2 -translate-y-1/2 group-hover/cover:-translate-y-[55%]",
];

/**
 * Three photos fanned as a stack: one flat in front, one tucked to each side.
 * Layout only — colour and type come from the page around it.
 */
export function CoverStack({
  images,
  alt,
  className,
  ratioClassName,
  style,
  lockGestures,
}: CoverStackProps) {
  // Slot order is [left, right, front]; the first real photo is the front one.
  const real = images ?? [];
  const front = real[0] ?? FALLBACK_COVERS[0]!;
  const left = real[1] ?? FALLBACK_COVERS[1]!;
  const right = real[2] ?? FALLBACK_COVERS[2]!;
  const photos = [left, right, front];

  return (
    <div
      className={cn(
        "group/cover relative overflow-hidden bg-neutral-0/[0.035]",
        ratioClassName ?? "aspect-square",
        lockGestures && "select-none [-webkit-touch-callout:none]",
        className,
      )}
      style={style}
      onContextMenu={lockGestures ? (event) => event.preventDefault() : undefined}
    >
      {photos.map((src, index) => {
        const isFront = index === 2;
        return (
          <div
            key={index}
            className={cn(
              "absolute overflow-hidden rounded-[9px] bg-neutral-800 ring-2 ring-white/20",
              "shadow-[0_4px_14px_rgba(0,0,0,0.35)] transition-[translate,box-shadow] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
              "group-hover/cover:shadow-[0_16px_34px_rgba(0,0,0,0.6)]",
              SLOTS[index],
            )}
          >
            <FadeImage
              src={src}
              alt={isFront ? alt : ""}
              aria-hidden={isFront ? undefined : true}
              loading="lazy"
              decoding="async"
              draggable={lockGestures ? false : undefined}
              onContextMenu={lockGestures ? (event) => event.preventDefault() : undefined}
              className="h-full w-full object-cover"
            />
          </div>
        );
      })}
    </div>
  );
}
