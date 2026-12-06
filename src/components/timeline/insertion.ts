/**
 * Shared vocabulary for the "insert a moment" choreography on the featured
 * filmstrip (Animation-PRD §12). The page owns the phase and the flying clone
 * of the add button; the strip owns the dashed box and the card make-way.
 * Durations live here so both halves stay in sync.
 */

export type InsertPhase = "idle" | "opening" | "open" | "closing";

/** Add button flight + cards making way. */
export const INSERT_OPEN_MS = 350;
/** Dashed box growing around the landed tile. */
export const INSERT_EXPAND_MS = 300;
/** Everything rewinding on cancel — always shorter than the entry. */
export const INSERT_CLOSE_MS = 260;
export const INSERT_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
/** Edge of the square add tile (and of the box's seed rect). */
export const INSERT_TILE = 48;
/** The dashed box starts as a small squircle around the landed tile. */
export const INSERT_SEED = INSERT_TILE + 16;

export interface InsertionGeometryInput {
  /** Focused card's layout left inside the scroller, in px. */
  cardOffsetLeft: number;
  cardWidth: number;
  scrollLeft: number;
  /** Scroller client height (includes its vertical padding). */
  scrollerHeight: number;
  /** Shared card height, in px. */
  cardHeight: number;
  gap: number;
}

export interface InsertionGeometry {
  /** Final dashed-box rect, in the strip wrapper's coordinate space. */
  boxLeft: number;
  boxTop: number;
  boxWidth: number;
  boxHeight: number;
  /** Extra translate applied to each side of the focused card, in px. */
  shift: number;
}

/**
 * The box opens on the boundary right after the focused card: cards at or
 * before the focus slide left by `shift`, later cards slide right, and the
 * dashed box takes the freed space minus one gutter of breathing room.
 */
export function insertionGeometry({
  cardOffsetLeft,
  cardWidth,
  scrollLeft,
  scrollerHeight,
  cardHeight,
  gap,
}: InsertionGeometryInput): InsertionGeometry {
  const boxWidth = Math.round(cardHeight * 0.72);
  const boundary = cardOffsetLeft - scrollLeft + cardWidth + gap / 2;
  return {
    boxLeft: boundary - boxWidth / 2,
    boxTop: (scrollerHeight - cardHeight) / 2,
    boxWidth,
    boxHeight: cardHeight,
    shift: (boxWidth + gap) / 2,
  };
}
