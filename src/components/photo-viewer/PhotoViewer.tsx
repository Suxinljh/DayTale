import { useEffect } from "react";
import {
  Cancel01FreeIcons,
  ChevronLeftFreeIcons,
  ChevronRightFreeIcons,
  Delete02FreeIcons,
  Download01FreeIcons,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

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
      className="fixed inset-0 z-50 flex flex-col bg-neutral-1000/95 text-neutral-0 backdrop-blur-xl"
    >
      <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 text-xs text-neutral-450 sm:px-6">
        <div className="min-w-0">
          <p className="truncate">{asset.filename}</p>
          <p className="mt-0.5 text-neutral-600">
            {formatEventDate(momentDate)} · {formatBytes(asset.size)} · {index + 1} /{" "}
            {assets.length}
          </p>
        </div>

        <div className="flex items-center gap-4">
          {asset.originalUrl ? (
            <a
              href={asset.originalUrl}
              download={asset.filename}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-neutral-0"
            >
              <HugeiconsIcon icon={Download01FreeIcons} aria-hidden className="size-4" />
              <span className="hidden sm:inline">下载</span>
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => onDelete(asset)}
            className="inline-flex items-center gap-1.5 transition-colors hover:text-neutral-0"
          >
            <HugeiconsIcon icon={Delete02FreeIcons} aria-hidden className="size-4" />
            <span className="hidden sm:inline">删除</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭大图"
            className="transition-colors hover:text-neutral-0"
          >
            <HugeiconsIcon icon={Cancel01FreeIcons} aria-hidden className="size-5" />
          </button>
        </div>
      </header>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-2 pb-4">
        <button
          type="button"
          onClick={() => onNavigate(index - 1)}
          disabled={isFirst}
          aria-label="上一张"
          className="absolute left-2 z-10 rounded-full border border-line bg-neutral-0/10 p-2 text-neutral-0 backdrop-blur-md transition-colors hover:bg-neutral-0/20 disabled:opacity-20 sm:left-6"
        >
          <HugeiconsIcon icon={ChevronLeftFreeIcons} aria-hidden className="size-6" />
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
          aria-label="下一张"
          className="absolute right-2 z-10 rounded-full border border-line bg-neutral-0/10 p-2 text-neutral-0 backdrop-blur-md transition-colors hover:bg-neutral-0/20 disabled:opacity-20 sm:right-6"
        >
          <HugeiconsIcon icon={ChevronRightFreeIcons} aria-hidden className="size-6" />
        </button>
      </div>
    </div>
  );
}
