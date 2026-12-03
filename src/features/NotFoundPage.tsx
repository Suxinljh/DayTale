import { Link } from "react-router";

import { EmptyState } from "@/components/ui/empty-state";

export function NotFoundPage() {
  return (
    <EmptyState
      eyebrow="404"
      title="This page isn't in the album."
      description="The link may be old, or the page was moved. Head back to your featured album to keep browsing."
      action={
        <Link
          to="/"
          className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-medium text-paper transition-colors hover:bg-ink/85"
        >
          Back to Featured
        </Link>
      }
    />
  );
}
