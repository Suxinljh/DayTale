import { useEffect } from "react";
import { ChevronLeft, ChevronRight, Download, Trash2, X } from "lucide-react";

import { formatBytes, formatEventDate } from "@/lib/format";
import type { AssetView } from "@shared/types";

interface PhotoViewerProps {
  assets: AssetView[];
  index: number;
  momentDate: string;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onDelete: (asset: AssetView) => void;
}

export function PhotoViewer({
  assets,
  index,
  momentDate,
  onClose,
  onNavigate,
  onDelete,
}: PhotoViewerProps) {
  const asset = assets[index];
  const isFirst = index === 0;
  const isLast = index === assets.length - 1;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft" && !isFirst) onNavigate(index - 1);
      if (event.key === "ArrowRight" && !isLast) onNavigate(index + 1);
    };

    window.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [index, isFirst, isLast, onClose, onNavigate]);

  if (!asset) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={asset.filename}
      className="fixed inset-0 z-50 flex flex-col bg-ink text-paper"
    >
      <header className="flex items-center justify-between gap-4 px-4 py-3 text-xs text-paper/70 sm:px-6">
        <div className="min-w-0">
          <p className="truncate">{asset.filename}</p>
          <p className="mt-0.5 text-paper/50">
            {formatEventDate(momentDate)} · {formatBytes(asset.size)} · {index + 1} /{" "}
            {assets.length}
          </p>
        </div>

        <div className="flex items-center gap-4">
          {asset.originalUrl ? (
            <a
              href={asset.originalUrl}
              download={asset.filename}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-paper"
            >
              <Download aria-hidden className="size-4" />
              <span className="hidden sm:inline">Download</span>
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => onDelete(asset)}
            className="inline-flex items-center gap-1.5 transition-colors hover:text-paper"
          >
            <Trash2 aria-hidden className="size-4" />
            <span className="hidden sm:inline">Delete</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="transition-colors hover:text-paper"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </header>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-2 pb-4">
        <button
          type="button"
          onClick={() => onNavigate(index - 1)}
          disabled={isFirst}
          aria-label="Previous photo"
          className="absolute left-2 z-10 rounded-full bg-ink/50 p-2 transition-opacity hover:bg-ink/70 disabled:opacity-20 sm:left-6"
        >
          <ChevronLeft aria-hidden className="size-6" />
        </button>

        <img
          src={asset.originalUrl ?? asset.thumbnailUrl ?? ""}
          alt={asset.filename}
          className="max-h-full max-w-full object-contain"
        />

        <button
          type="button"
          onClick={() => onNavigate(index + 1)}
          disabled={isLast}
          aria-label="Next photo"
          className="absolute right-2 z-10 rounded-full bg-ink/50 p-2 transition-opacity hover:bg-ink/70 disabled:opacity-20 sm:right-6"
        >
          <ChevronRight aria-hidden className="size-6" />
        </button>
      </div>
    </div>
  );
}
