import { useCallback, useEffect, useRef, useState } from "react";
import { MoreHorizontalFreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

import { cn } from "@/lib/utils";

export interface MoreMenuAction {
  key: string;
  label: string;
  icon?: IconSvgElement;
  onSelect: () => void;
}

interface MoreMenuProps {
  /** Accessible name for the trigger, e.g. "瞬间操作". */
  label: string;
  actions: MoreMenuAction[];
  className?: string;
}

/** Closing keeps the panel mounted for one short fade — see `motion-out`. */
type Phase = "closed" | "open" | "closing";

/**
 * The title-row "more" affordance: one trigger, one panel, a list of actions.
 * Page actions that are not primary live here so the header stays a title plus
 * a single quiet control, and adding an action later is one array entry.
 */
export function MoreMenu({ label, actions, className }: MoreMenuProps) {
  const [phase, setPhase] = useState<Phase>("closed");
  const rootRef = useRef<HTMLDivElement>(null);
  const open = phase === "open";

  const close = useCallback(() => {
    setPhase((current) => (current === "open" ? "closing" : current));
  }, []);

  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(() => setPhase("closed"), 140);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "open") return;

    const handlePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [phase, close]);

  return (
    <div ref={rootRef} className={cn("relative shrink-0", className)}>
      <button
        type="button"
        onClick={() => setPhase((current) => (current === "open" ? "closing" : "open"))}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "grid size-9 place-items-center rounded-full text-neutral-450 transition-colors hover:bg-neutral-800 hover:text-neutral-0",
          open && "bg-neutral-800 text-neutral-0",
        )}
      >
        <HugeiconsIcon
          icon={MoreHorizontalFreeIcons}
          size={18}
          strokeWidth={1.6}
          aria-hidden
        />
      </button>

      {phase !== "closed" ? (
        <div
          role="menu"
          className={cn(
            "absolute top-[calc(100%+8px)] right-0 z-50 w-[188px] overflow-hidden rounded-[18px] border border-line bg-paper-raised p-1.5 shadow-[0_28px_70px_-28px_rgba(0,0,0,0.96)]",
            phase === "open" ? "motion-pop" : "motion-out pointer-events-none",
          )}
        >
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                action.onSelect();
              }}
              className="flex w-full items-center gap-2.5 rounded-[13px] px-3 py-2.5 text-left text-[13px] text-neutral-200 transition-colors hover:bg-neutral-0/[0.06] hover:text-neutral-0"
            >
              {action.icon ? (
                <HugeiconsIcon
                  icon={action.icon}
                  size={16}
                  strokeWidth={1.6}
                  aria-hidden
                />
              ) : null}
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
