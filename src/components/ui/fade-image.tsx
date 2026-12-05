import { useLayoutEffect, useRef, useState, type ImgHTMLAttributes } from "react";

import { cn } from "@/lib/utils";
import { useCachedImage } from "@/features/image-cache/react/use-cached-image";
import type { ImageIntent } from "@/features/image-cache/core/types";

interface FadeImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  /**
   * Fires once the bitmap is paintable — including the cache-hit path, where
   * `onLoad` may already have happened before React attached the handler.
   */
  onReady?: () => void;
  /**
   * Why this image is on screen. `view` means the user asked for the full
   * photo, which is the only case where an original may be cached locally.
   */
  intent?: ImageIntent;
}

/**
 * An <img> that fades in once it has decoded.
 *
 * A cached image is already `complete` when React commits, so it is switched
 * to opaque in a layout effect — before paint — and never plays the fade.
 * Images still in flight keep their placeholder visible until `load` fires.
 * Loading only ever changes opacity: no blur-up, no scale, so the frame never
 * moves while a photo arrives.
 *
 * The URL comes from the image cache, not straight from props: a local hit
 * swaps in a Blob URL, everything else keeps the signed URL. Call sites stay
 * unaware of which one they got.
 */
export function FadeImage({
  className,
  onLoad,
  onReady,
  src,
  intent = "browse",
  ...props
}: FadeImageProps) {
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  const onReadyRef = useRef(onReady);
  const cached = useCachedImage(src, intent);
  const resolvedSrc = cached.src;

  onReadyRef.current = onReady;

  useLayoutEffect(() => {
    if (!ref.current?.complete) return;
    setReady(true);
    onReadyRef.current?.();
  }, [resolvedSrc]);

  return (
    <img
      {...props}
      ref={ref}
      src={resolvedSrc}
      onLoad={(event) => {
        setReady(true);
        onLoad?.(event);
        onReadyRef.current?.();
      }}
      className={cn(
        "transition-opacity duration-200 ease-[var(--ease-soft)] motion-reduce:transition-none",
        ready ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}
