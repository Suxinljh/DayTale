/**
 * The shared look of a horizontal filmstrip: one frame at full size near the
 * centre, neighbours receding with distance. The album's moments and a
 * moment's photos are the same gesture at two scales, so the falloff constants
 * and the per-frame math live here instead of being written twice.
 */

/**
 * Exponential distance falloff, in px. A frame one `STRIP_REACH` away keeps
 * ~37% of the full-size delta, so every frame further out is visibly smaller
 * than the one before it instead of all parking at the same size after a single
 * step. Kept large: the strip should read as depth, not as a stepped stack.
 */
const STRIP_REACH = 2500;

/** Size and opacity of a frame far from the centre. */
const MIN_SCALE = 0.58;
const MIN_OPACITY = 0.42;

export interface StripFrame {
  scale: number;
  /** Horizontal pull toward the focus, in px. */
  translate: number;
  opacity: number;
  /** Alpha of the frame's border — the centred frame catches the light. */
  borderAlpha: number;
}

/**
 * @param card The frame being laid out. Only its width is read, so the result
 *   stays stable while the frame is being scaled.
 * @param distance From the frame's untransformed centre to the focus, in px.
 * @param before Whether the frame sits before the focus on the strip.
 */
export function stripFrame(
  card: HTMLElement,
  distance: number,
  before: boolean,
): StripFrame {
  // Exponential, not clamped: the decay keeps going past the neighbours, so the
  // third and fourth frames are still smaller than the second.
  const near = Math.exp(-distance / STRIP_REACH);
  const scale = MIN_SCALE + (1 - MIN_SCALE) * near;
  // Expressed as a pull toward the focus instead of a transform-origin flip:
  // shrinking around the centre would open half the shrink as air on both
  // sides, so the gap beside the focus frame would keep growing with every
  // frame. Pulling by exactly that half keeps the inner gutters at the gap.
  const pull = ((1 - scale) * card.offsetWidth) / 2;

  return {
    scale,
    translate: before ? pull : -pull,
    opacity: MIN_OPACITY + (1 - MIN_OPACITY) * near,
    borderAlpha: 0.1 + 0.48 * near,
  };
}
