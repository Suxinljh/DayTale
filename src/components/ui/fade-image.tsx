import { useLayoutEffect, useRef, useState, type ImgHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

interface FadeImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  /**
   * Fires once the bitmap is paintable — including the cache-hit path, where
   * `onLoad` may already have happened before React attached the handler.
   */
  onReady?: () => void;
}

/**
 * An <img> that fades in once it has decoded.
 *
 * A cached image is already `complete` when React commits, so it is switched
 * to opaque in a layout effect — before paint — and never plays the fade.
 * Images still in flight keep their placeholder visible until `load` fires.
 * Loading only ever changes opacity: no blur-up, no scale, so the frame never
 * moves while a photo arrives.
 */
export function FadeImage({ className, onLoad, onReady, src, ...props }: FadeImageProps) {
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  const onReadyRef = useRef(onReady);

  onReadyRef.current = onReady;

  useLayoutEffect(() => {
    if (!ref.current?.complete) return;
    setReady(true);
    onReadyRef.current?.();
  }, [src]);

  return (
    <img
      {...props}
      ref={ref}
      src={src}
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
