import { Link } from "react-router";

import { Cover } from "@/components/ui/cover";
import { formatEventDate, pluralize } from "@/lib/format";
import type { MomentSummary } from "@shared/types";

export function MomentCard({
  moment,
  albumId,
}: {
  moment: MomentSummary;
  albumId: string;
}) {
  return (
    <Link
      to={`/albums/${albumId}/moments/${moment.id}`}
      className="group block w-[15rem] shrink-0 snap-start sm:w-[17rem]"
    >
      <Cover
        src={moment.coverUrl}
        alt={moment.coverUrl ? `${moment.title} cover` : ""}
        seed={moment.id}
        ratioClassName="aspect-[4/5]"
      />
      <p className="mt-4 text-[11px] tracking-[0.16em] text-muted uppercase">
        {formatEventDate(moment.eventDate)}
      </p>
      <h3 className="mt-1.5 text-xl leading-snug decoration-line underline-offset-4 group-hover:underline">
        {moment.title}
      </h3>
      {moment.description ? (
        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">
          {moment.description}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted">{pluralize(moment.photoCount, "photo")}</p>
    </Link>
  );
}
