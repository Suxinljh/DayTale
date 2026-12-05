import type { ReactNode } from "react";

interface EmptyStateProps {
  eyebrow?: string;
  title: string;
  description: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  eyebrow,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-start gap-4 rounded-[28px] border border-dashed border-line bg-neutral-0/[0.02] px-8 py-16 sm:px-12 ${className ?? ""}`}
    >
      {eyebrow ? (
        <span className="text-[10px] tracking-[0.28em] text-neutral-450 uppercase">
          {eyebrow}
        </span>
      ) : null}
      <h2 className="max-w-xl text-3xl leading-tight sm:text-4xl">{title}</h2>
      <p className="max-w-md text-sm leading-relaxed text-muted">{description}</p>
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}
