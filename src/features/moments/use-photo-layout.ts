import { useCallback, useState } from "react";

export type PhotoLayout = "grid" | "timeline";

const STORAGE_KEY = "daytale:photo-layout";

/**
 * How the photos of a moment are laid out. It is a reading preference rather
 * than page state, so a visitor who prefers the strip keeps it across moments
 * and visits instead of re-picking it every time.
 */
function readLayout(): PhotoLayout {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "timeline" ? "timeline" : "grid";
  } catch {
    // Storage can throw when blocked; the default is always usable.
    return "grid";
  }
}

export function usePhotoLayout() {
  const [layout, setLayout] = useState<PhotoLayout>(readLayout);

  const chooseLayout = useCallback((next: PhotoLayout) => {
    setLayout(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Persisting is a nicety; the choice still applies to this visit.
    }
  }, []);

  return [layout, chooseLayout] as const;
}
