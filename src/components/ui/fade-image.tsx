import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ImgHTMLAttributes,
} from "react";
import { Spinner } from "@heroui/react";
import { ImageNotFound01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { cn } from "@/lib/utils";
import { useInViewOnce } from "@/lib/use-in-view-once";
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
  /**
   * What the frame shows before a URL exists. `none` leaves whatever background
   * the parent already paints; `spinner` says this photo is worth a progress cue
   * on its own, one frame at a time, rather than a page-level skeleton.
   */
  placeholder?: "none" | "spinner";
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
  alt,
  className,
  height,
  onError,
  onLoad,
  onReady,
  src,
  style,
  width,
  intent = "browse",
  placeholder = "none",
  ...props
}: FadeImageProps) {
  const [ready, setReady] = useState(false);
  /** The URL that failed to decode; a later URL must not inherit the failure. */
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const ref = useRef<HTMLImageElement>(null);
  const onReadyRef = useRef(onReady);
  /** Whatever is currently standing in the frame — placeholder or <img>. */
  const frameRef = useRef<HTMLElement | null>(null);
  const inView = useInViewOnce(frameRef);
  const cached = useCachedImage(src, intent, inView);
  const resolvedSrc = cached.src;
  /** Declared size, used to reserve the frame before any bitmap exists. */
  const ratio =
    typeof width === "number" && typeof height === "number" && height > 0
      ? `${width} / ${height}`
      : undefined;

  onReadyRef.current = onReady;

  const attachFrame = useCallback((node: HTMLElement | null) => {
    frameRef.current = node;
  }, []);

  const attachImage = useCallback((node: HTMLImageElement | null) => {
    ref.current = node;
    frameRef.current = node;
  }, []);

  useLayoutEffect(() => {
    const img = ref.current;
    // A src-less <img> also reports `complete`, so painting it would flash the
    // browser's broken-image icon and the alt text. Only a real bitmap counts.
    if (!img || !resolvedSrc || !img.complete || img.naturalWidth === 0) return;
    setReady(true);
    onReadyRef.current?.();
  }, [resolvedSrc]);

  if (!resolvedSrc || failedSrc === resolvedSrc) {
    // Nothing to point at yet (cache lookup in flight, or an asset with no URL):
    // hold the frame instead of mounting an <img> that renders as broken. The
    // intrinsic ratio keeps the space reserved while the URL is being resolved.
    const failed = failedSrc === resolvedSrc;

    return (
      <div
        aria-hidden
        ref={attachFrame}
        className={cn(
          (failed || placeholder === "spinner") && "flex items-center justify-center",
          className,
        )}
        style={{ ...style, aspectRatio: ratio }}
      >
        {failed ? (
          <HugeiconsIcon
            icon={ImageNotFound01FreeIcons}
            className="size-5 text-neutral-600"
          />
        ) : placeholder === "spinner" ? (
          <Spinner size="md" color="current" className="text-neutral-450" />
        ) : null}
      </div>
    );
  }

  return (
    <img
      {...props}
      ref={attachImage}
      src={resolvedSrc}
      alt={alt}
      width={width}
      height={height}
      style={{ ...style, aspectRatio: ratio }}
      onLoad={(event) => {
        setReady(true);
        onLoad?.(event);
        onReadyRef.current?.();
      }}
      onError={(event) => {
        // A URL that expires or fails for good has to leave a mark: the frame
        // would otherwise stay empty forever, indistinguishable from loading.
        setFailedSrc(resolvedSrc);
        onError?.(event);
      }}
      className={cn(
        "transition-opacity duration-200 ease-[var(--ease-soft)] motion-reduce:transition-none",
        ready ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}
