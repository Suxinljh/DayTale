import { useEffect, useRef } from "react";
import { Spinner } from "@heroui/react";

interface LoadMoreSentinelProps {
  /** False when the list is complete — the sentinel then renders nothing. */
  active: boolean;
  onVisible: () => void;
  label?: string;
}

/**
 * Invisible marker at the end of a list. Scrolling it into view (with a generous
 * margin) asks the owning infinite query for the next page, so lists paginate on
 * their own without a "load more" button.
 */
export function LoadMoreSentinel({
  active,
  onVisible,
  label = "正在加载更多…",
}: LoadMoreSentinelProps) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onVisible);

  useEffect(() => {
    callbackRef.current = onVisible;
  }, [onVisible]);

  useEffect(() => {
    const node = nodeRef.current;
    if (!node || !active) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callbackRef.current();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [active]);

  if (!active) return null;

  return (
    <div
      ref={nodeRef}
      className="flex items-center justify-center gap-3 py-10 text-[11px] text-neutral-450"
    >
      <Spinner size="sm" color="current" aria-hidden />
      {label}
    </div>
  );
}
