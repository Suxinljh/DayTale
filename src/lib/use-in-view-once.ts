import { useEffect, useState, type RefObject } from "react";

/** How far ahead of the viewport a photo may start loading. */
const DEFAULT_ROOT_MARGIN = "600px";

/**
 * True once the element has come within `rootMargin` of the viewport, and stays
 * true afterwards.
 *
 * Photo frames use it to decide when a download may begin. The image cache
 * resolves on mount, which on its own would put every photo of a page on the
 * wire at once and starve the ones actually on screen.
 */
export function useInViewOnce(
  ref: RefObject<HTMLElement | null>,
  rootMargin: string = DEFAULT_ROOT_MARGIN,
): boolean {
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    if (seen) return;
    const node = ref.current;
    if (!node) return;

    // A node without a layout box can never intersect: an asset that declares
    // no width/height reserves no space. Let it resolve rather than hold the
    // frame forever.
    const box = node.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) {
      setSeen(true);
      return;
    }

    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, rootMargin, seen]);

  return seen;
}
