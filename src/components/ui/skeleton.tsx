import { Skeleton as HeroSkeleton } from "@heroui/react";
import type { CSSProperties } from "react";

/**
 * HeroUI Skeleton, wrapped so every call site keeps passing only layout
 * classes (`h-4 w-24`, `aspect-[16/7]`). Colour, radius and the breathing
 * curve are set once in `styles/index.css`: the component's own classes are
 * unlayered, so they beat Tailwind utilities and cannot be adjusted per call
 * site — the radius travels through inline `--skeleton-radius` instead.
 */
export function Skeleton({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return <HeroSkeleton className={className} style={style} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="加载中">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-10 w-2/3 max-w-md" />
      <Skeleton className="aspect-[16/7] w-full" />
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="aspect-[4/3]" />
        <Skeleton className="aspect-[4/3]" />
        <Skeleton className="aspect-[4/3]" />
      </div>
    </div>
  );
}
