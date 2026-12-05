import { useCallback, useEffect, useState, type AnimationEvent } from "react";
import { createPortal } from "react-dom";
import {
  Cancel01FreeIcons,
  ChevronLeftFreeIcons,
  ChevronRightFreeIcons,
  Delete02FreeIcons,
  Download01FreeIcons,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Spinner } from "@heroui/react";

import { FadeImage } from "@/components/ui/fade-image";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatBytes, formatEventDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { imagePreloader, preloadImage } from "@/features/image-cache/core/preload-queue";
import { useImageCache } from "@/features/image-cache/react/image-cache-context";
import type { AssetView } from "@shared/types";

interface PhotoViewerProps {
  assets: AssetView[];
  index: number;
  momentDate: string;
  /** Delete in flight — keeps the confirmation's confirm button honest. */
  deleting?: boolean;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onDelete: (asset: AssetView) => void;
}

export function PhotoViewer({
  assets,
  index,
  momentDate,
  deleting = false,
  onClose,
  onNavigate,
  onDelete,
}: PhotoViewerProps) {
  const asset = assets[index];
  const isFirst = index === 0;
  const isLast = index === assets.length - 1;
  const { accountId } = useImageCache();

  /** The exit has to play before the parent unmounts the dialog. */
  const [closing, setClosing] = useState(false);
  /** Delete is destructive-ish, so it asks once before the photo leaves. */
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  /** Which asset has finished decoding — keeps the spinner per-photo, never stale. */
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loaded = loadedId === asset?.id;

  const requestClose = useCallback(() => {
    if (closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClose();
      return;
    }
    setClosing(true);
  }, [closing, onClose]);

  /** The dialog's own 140ms fade ends the visit. */
  const handleAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (!closing || event.target !== event.currentTarget) return;
    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // While the confirmation is modal, Escape and the arrows belong to it —
      // otherwise the same Escape would both dismiss the prompt and close the
      // viewer underneath.
      if (closing || confirmingDelete) return;
      if (event.key === "Escape") requestClose();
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
  }, [index, isFirst, isLast, closing, confirmingDelete, requestClose, onNavigate]);

  /**
   * The photo is on screen, so its neighbours are one arrow key away. Warm them
   * once the current one is paintable — never before, or a slow first photo
   * would be competing with two downloads it may never need.
   */
  useEffect(() => {
    if (!loaded) return;

    imagePreloader.cancelAll();
    for (const neighbour of [assets[index - 1], assets[index + 1]]) {
      if (!neighbour) continue;
      preloadImage(accountId, neighbour.originalUrl ?? neighbour.thumbnailUrl, "view");
    }
  }, [loaded, index, assets, accountId]);

  /** Closing the viewer cancels whatever the last navigation queued. */
  useEffect(() => () => imagePreloader.cancelAll(), []);

  if (!asset) return null;

  const src = asset.originalUrl ?? asset.thumbnailUrl ?? "";

  /* Portalled to <body>: the route container is animated on entry, and any
     ancestor that keeps a transform or opacity<1 becomes the containing block
     for `position: fixed` plus its own stacking context — which traps the
     dialog under the sticky app nav instead of over it. */
  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={asset.filename}
        onAnimationEnd={handleAnimationEnd}
        className={cn(
          "fixed inset-0 z-50 flex flex-col bg-neutral-1000/95 text-neutral-0 backdrop-blur-xl",
          closing ? "motion-out pointer-events-none" : "motion-fade-fast",
        )}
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
                <HugeiconsIcon
                  icon={Download01FreeIcons}
                  aria-hidden
                  className="size-4"
                />
                <span className="hidden sm:inline">下载</span>
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-neutral-0"
            >
              <HugeiconsIcon icon={Delete02FreeIcons} aria-hidden className="size-4" />
              <span className="hidden sm:inline">删除</span>
            </button>
            <button
              type="button"
              onClick={requestClose}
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

          {/* Two layers on purpose: the chamber settles forward once when the
            dialog opens, while the keyed inner frame replays a plain fade on
            every 上一张/下一张. Photos never slide. */}
          <div className="motion-image relative flex h-full w-full items-center justify-center">
            <div
              key={asset.id}
              className="motion-fade-fast relative flex h-full w-full items-center justify-center"
            >
              {!loaded ? (
                <Spinner
                  size="md"
                  color="current"
                  aria-hidden
                  className="absolute text-neutral-450"
                />
              ) : null}
              <FadeImage
                src={src}
                alt={asset.filename}
                intent="view"
                // Either way the spinner has done its job: a photo that failed to
                // load must not spin forever.
                onReady={() => setLoadedId(asset.id)}
                onError={() => setLoadedId(asset.id)}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>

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

      <ConfirmDialog
        isOpen={confirmingDelete}
        title="删除这张照片？"
        body="这张照片将移入回收站。移入回收站后，7 天内可在「设置」中恢复，到期自动永久清理。"
        confirmLabel="移入回收站"
        pendingLabel="正在移入…"
        isPending={deleting}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => {
          setConfirmingDelete(false);
          onDelete(asset);
        }}
      />
    </>,
    document.body,
  );
}
