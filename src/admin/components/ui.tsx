import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Console primitives. Kept tiny on purpose: the product's editorial components
 * (covers, timelines) do not fit an operations table, and pulling them in would
 * drag product code into the admin bundle.
 */

export function Panel({
  title,
  actions,
  children,
  className,
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-[18px] border border-line bg-neutral-0/[0.03]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          {title ? (
            <h2 className="text-[14px] font-medium text-ink">{title}</h2>
          ) : (
            <span />
          )}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "danger";
}) {
  return (
    <div className="rounded-[16px] border border-line bg-neutral-0/[0.03] px-5 py-4">
      <p className="text-[12px] text-muted">{label}</p>
      <p
        className={cn(
          "mt-2 font-display text-[26px] leading-none",
          tone === "danger" ? "text-red-400" : "text-ink",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-2 text-[12px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function Pill({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "ok" | "warn" | "danger";
  children: ReactNode;
}) {
  const tones = {
    neutral: "bg-neutral-0/[0.08] text-neutral-300",
    ok: "bg-emerald-500/15 text-emerald-300",
    warn: "bg-amber-500/15 text-amber-300",
    danger: "bg-red-500/15 text-red-300",
  } as const;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] leading-5",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Table({
  head,
  children,
  empty,
}: {
  head: string[];
  children: ReactNode;
  empty?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="text-[11px] uppercase tracking-wide text-muted">
            {head.map((label) => (
              <th key={label} className="whitespace-nowrap px-5 py-3 font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {empty ? (
            <tr>
              <td colSpan={head.length} className="px-5 py-10 text-center text-muted">
                暂无数据
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Td({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <td className={cn("px-5 py-3 align-middle text-neutral-300", className)}>
      {children}
    </td>
  );
}

export function LoadMore({
  hasMore,
  busy,
  onClick,
}: {
  hasMore: boolean;
  busy?: boolean;
  onClick: () => void;
}) {
  if (!hasMore) return null;
  return (
    <div className="border-t border-line px-5 py-3">
      <button
        type="button"
        disabled={busy}
        onClick={onClick}
        className="text-[12px] text-muted transition-colors hover:text-ink disabled:opacity-40"
      >
        {busy ? "加载中…" : "加载更多"}
      </button>
    </div>
  );
}

export const inputClass =
  "h-9 rounded-lg border border-line bg-neutral-0/[0.04] px-3 text-[13px] text-ink outline-none placeholder:text-neutral-600 focus:border-neutral-500";

export const actionClass =
  "text-[12px] text-muted transition-colors hover:text-ink disabled:opacity-40";

export const dangerActionClass =
  "text-[12px] text-red-400/80 transition-colors hover:text-red-300 disabled:opacity-40";
