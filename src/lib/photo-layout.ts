import type { PhotoLayout } from "@shared/types";

/**
 * One list for both places that offer the choice — the gallery's own toggle and
 * the account default in settings — so the labels cannot drift apart.
 */
export const PHOTO_LAYOUT_OPTIONS: { value: PhotoLayout; label: string }[] = [
  { value: "grid", label: "宫格" },
  { value: "timeline", label: "时间线" },
];
