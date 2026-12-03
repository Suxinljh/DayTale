import { Link } from "react-router";

import { Cover } from "@/components/ui/cover";
import { formatRelativeTime, pluralize } from "@/lib/format";
import type { AlbumSummary } from "@shared/types";

export function AlbumCard({ album }: { album: AlbumSummary }) {
  return (
    <Link to={`/albums/${album.id}`} className="group block">
      <Cover
        src={album.coverUrl}
        alt={album.coverUrl ? `${album.title} cover` : ""}
        seed={album.id}
        ratioClassName="aspect-[4/3]"
      />
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <h3 className="truncate text-lg decoration-line underline-offset-4 group-hover:underline">
          {album.title}
        </h3>
        {album.featured ? (
          <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] tracking-[0.12em] text-accent uppercase">
            Featured
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-muted">
        {pluralize(album.momentCount, "moment")} · {pluralize(album.photoCount, "photo")} ·
        updated {formatRelativeTime(album.updatedAt)}
      </p>
    </Link>
  );
}
