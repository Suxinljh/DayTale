/**
 * WAAPI helper for the two places CSS animation cannot reach: re-running an
 * entrance on an element that is already mounted (route change, auth mode
 * switch). Everything else lives as `motion-*` classes in `styles/index.css`.
 *
 * Values mirror the `--motion-*` tokens there; keep the two in sync.
 */
export const MOTION = {
  base: 200,
  easeSoft: "cubic-bezier(0.22, 1, 0.36, 1)",
} as const;

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Fade in from 4px below. Deliberately enter-only: an exit would hold the old
 * page on screen while the next one loads, which reads as lag on a photo app.
 */
export function playRise(node: HTMLElement, duration: number = MOTION.base) {
  if (prefersReducedMotion()) return;

  node.animate(
    [
      { opacity: 0, transform: "translateY(4px)" },
      { opacity: 1, transform: "none" },
    ],
    { duration, easing: MOTION.easeSoft },
  );
}
