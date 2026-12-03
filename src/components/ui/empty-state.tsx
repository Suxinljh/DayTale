import type { ReactNode } from "react";

interface EmptyStateProps {
  eyebrow?: string;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ eyebrow, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-start gap-4 border border-dashed border-line bg-paper-raised px-8 py-16 sm:px-12 ${className ?? ""}`}
    >
      {eyebrow ? (
        <span className="text-xs tracking-[0.18em] text-muted uppercase">{eyebrow}</span>
      ) : null}
      <h2 className="max-w-xl text-3xl leading-tight sm:text-4xl">{title}</h2>
      <p className="max-w-md text-sm leading-relaxed text-muted">{description}</p>
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}
