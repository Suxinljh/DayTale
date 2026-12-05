import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation } from "react-router";
import { Avatar, Spinner } from "@heroui/react";
import { Logout01FreeIcons, Settings01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { cn } from "@/lib/utils";

interface UserMenuProps {
  name: string;
  email: string;
  initial: string;
  signingOut: boolean;
  /** Opens the shared sign-out confirmation; the shell owns the actual exit. */
  onSignOut: () => void;
}

/**
 * Top-right cluster from the reference: a gear and an avatar inside one floating
 * pill, with the account card dropping out of it. Signing out lives here because
 * the rail no longer carries the account block.
 */
/** Closing keeps the card mounted for one short fade — see `motion-out`. */
type Phase = "closed" | "open" | "closing";

export function UserMenu({ name, email, initial, signingOut, onSignOut }: UserMenuProps) {
  const [phase, setPhase] = useState<Phase>("closed");
  const rootRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const open = phase === "open";

  const closeMenu = useCallback(() => {
    setPhase((current) => (current === "open" ? "closing" : current));
  }, []);

  // Route changes dismiss the card immediately: it belongs to the old page.
  useEffect(() => {
    closeMenu();
  }, [pathname, closeMenu]);

  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(() => setPhase("closed"), 140);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "open") return;

    const handlePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };

    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [phase, closeMenu]);

  const onSettings = pathname === "/settings";

  return (
    <div ref={rootRef} className="relative flex shrink-0 items-center">
      {/* The pill itself is the liquid-glass surface; the account card hangs off
          the wrapper, outside it, so it is not clipped by the glass overflow. */}
      <div
        className="liquid-glass h-12 gap-1 px-2"
        style={{ "--lg-radius": "999px" } as CSSProperties}
      >
        <Link
          to="/settings"
          aria-label="设置"
          className={cn(
            "grid size-8 place-items-center rounded-full transition-colors hover:bg-neutral-0/[0.06] hover:text-neutral-0",
            onSettings ? "bg-neutral-0/[0.14] text-neutral-0" : "text-neutral-200",
          )}
        >
          <HugeiconsIcon
            icon={Settings01FreeIcons}
            size={19}
            strokeWidth={1.6}
            aria-hidden
          />
        </Link>

        <button
          type="button"
          onClick={() => setPhase((current) => (current === "open" ? "closing" : "open"))}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label="账号"
          className="rounded-full ring-offset-2 ring-offset-neutral-1000 outline-none"
        >
          <Avatar className="size-8 text-[13px] transition-colors hover:bg-neutral-700">
            <Avatar.Fallback className="bg-neutral-0/[0.12] text-[13px] font-medium text-neutral-0">
              {initial}
            </Avatar.Fallback>
          </Avatar>
        </button>
      </div>

      {phase !== "closed" ? (
        <div
          role="menu"
          className={cn(
            "absolute top-[calc(100%+12px)] right-0 z-50 w-[300px] overflow-hidden rounded-[22px] border border-line bg-[#141414] shadow-[0_36px_90px_-30px_rgba(0,0,0,0.98)]",
            phase === "open" ? "motion-pop" : "motion-out pointer-events-none",
          )}
        >
          <div className="flex items-center gap-3.5 px-5 py-5">
            <Avatar className="size-14">
              <Avatar.Fallback className="bg-neutral-0/[0.14] text-[17px] font-medium text-neutral-0">
                {initial}
              </Avatar.Fallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-[15px] leading-tight font-medium text-neutral-0">
                {name}
              </p>
              <p className="mt-1 truncate text-[12px] text-neutral-450">{email}</p>
            </div>
          </div>

          <div className="border-t border-line p-2">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                // The confirmation takes over from the card; leaving it open
                // underneath would fight the modal for the top layer.
                closeMenu();
                onSignOut();
              }}
              disabled={signingOut}
              className="flex w-full items-center gap-3 rounded-[14px] px-3 py-3 text-left text-[14px] text-neutral-200 transition-colors hover:bg-neutral-0/[0.06] hover:text-neutral-0 disabled:opacity-50"
            >
              <HugeiconsIcon
                icon={Logout01FreeIcons}
                size={18}
                strokeWidth={1.6}
                aria-hidden
              />
              {signingOut ? (
                <>
                  <Spinner size="sm" color="current" aria-hidden />
                  正在退出…
                </>
              ) : (
                "退出登录"
              )}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
