import { Link } from "react-router";

import { CoverStack } from "@/components/ui/cover-stack";
import { formatRelativeTime, countLabel } from "@/lib/format";
import type { AlbumSummary } from "@shared/types";

export function AlbumCard({ album }: { album: AlbumSummary }) {
  return (
    <Link to={`/albums/${album.id}`} className="group block">
      <CoverStack
        images={album.coverImages}
        alt={`${album.title} 封面`}
        ratioClassName="aspect-square"
        className="rounded-2xl"
      />
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <h3 className="truncate text-[17px] tracking-tight decoration-line underline-offset-4 group-hover:underline">
          {album.title}
        </h3>
        {album.featured ? (
          <span className="motion-fade-quick shrink-0 rounded-full border border-brand-a240 bg-brand-a140 px-2 py-0.5 text-[9px] tracking-[0.16em] text-brand-300 uppercase">
            精选
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-[11px] text-neutral-450">
        {countLabel(album.momentCount, "个瞬间")} ·{" "}
        {countLabel(album.photoCount, "张照片")} · 更新于{" "}
        {formatRelativeTime(album.updatedAt)}
      </p>
    </Link>
  );
}
