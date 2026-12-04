import { Link } from "react-router";

import { CoverStack } from "@/components/ui/cover-stack";
import { formatEventDate, countLabel } from "@/lib/format";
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
      draggable={false}
      onDragStart={(event) => event.preventDefault()}
      className="group block w-[15rem] shrink-0 snap-start sm:w-[17rem]"
    >
      <CoverStack
        images={moment.coverImages}
        alt={`${moment.title} 封面`}
        ratioClassName="aspect-square"
        className="rounded-2xl"
        lockGestures
      />
      <p className="mt-4 text-[10px] tracking-[0.24em] text-neutral-450 uppercase">
        {formatEventDate(moment.eventDate)}
      </p>
      <h3 className="mt-1.5 text-[19px] leading-snug decoration-line underline-offset-4 group-hover:underline">
        {moment.title}
      </h3>
      {moment.description ? (
        <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-neutral-450">
          {moment.description}
        </p>
      ) : null}
      <p className="mt-2 text-[11px] text-neutral-450">
        {countLabel(moment.photoCount, "张照片")}
      </p>
    </Link>
  );
}
