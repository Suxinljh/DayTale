import { FadeImage } from "@/components/ui/fade-image";

import type { AssetView } from "@shared/types";

interface PhotoMasonryProps {
  assets: AssetView[];
  onOpen: (index: number) => void;
}

/** Natural-ratio masonry via CSS columns — thumbnails first, originals on open. */
export function PhotoMasonry({ assets, onOpen }: PhotoMasonryProps) {
  return (
    <div className="columns-2 gap-4 sm:columns-3 lg:columns-4 [&>*]:mb-4">
      {assets.map((asset, index) => (
        <button
          key={asset.id}
          type="button"
          onClick={() => onOpen(index)}
          className="block w-full break-inside-avoid overflow-hidden rounded-xl bg-neutral-0/[0.06] text-left"
          aria-label={`Open ${asset.filename}`}
        >
          <FadeImage
            src={asset.thumbnailUrl ?? asset.originalUrl ?? undefined}
            alt={asset.filename}
            width={asset.width ?? undefined}
            height={asset.height ?? undefined}
            loading="lazy"
            decoding="async"
            // Each tile arrives on its own; a page skeleton would be gone long
            // before the last photo lands, so the wait is shown per tile.
            placeholder="spinner"
            className="h-auto w-full object-cover hover:opacity-90"
          />
        </button>
      ))}
    </div>
  );
}
