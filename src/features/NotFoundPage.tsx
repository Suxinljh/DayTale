import { Link } from "react-router";

import { EmptyState } from "@/components/ui/empty-state";

export function NotFoundPage() {
  return (
    <EmptyState
      eyebrow="404"
      title="这一页不在相册里。"
      description="链接可能太旧，或者页面被挪走了。回到精选相册继续翻吧。"
      action={
        <Link
          to="/"
          className="inline-flex h-11 items-center rounded-full bg-neutral-0 px-6 text-sm font-medium text-neutral-1000 transition-colors hover:bg-neutral-200"
        >
          回到精选
        </Link>
      }
    />
  );
}
