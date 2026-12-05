import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { BookOpen01FreeIcons, SparklesFreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

import { authClient } from "@/lib/auth-client";
import { playRise } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { imageCache } from "@/features/image-cache/core/cache-manager";
import { LogoMark } from "@/components/brand/LogoMark";
import { LiquidGlassFilter } from "@/components/ui/liquid-glass-filter";
import { SignOutDialog } from "@/components/ui/sign-out-dialog";
import { PageSkeleton } from "@/components/ui/skeleton";

import { UserMenu } from "./UserMenu";

const NAV_ITEMS: { to: string; label: string; icon: IconSvgElement; end: boolean }[] = [
  { to: "/", label: "精选", icon: SparklesFreeIcons, end: true },
  { to: "/albums", label: "相册", icon: BookOpen01FreeIcons, end: false },
];

function Brand() {
  return (
    <NavLink to="/" className="flex shrink-0 items-center gap-2.5 pr-1 pl-0.5">
      <LogoMark className="h-6 w-auto shrink-0" />
      <span className="hidden font-semibold text-lg leading-none tracking-tight sm:block">
        DayTale
      </span>
    </NavLink>
  );
}

/** Fixed grayscale field behind every signed-in screen. */
function ShellBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
      <div className="app-canvas absolute inset-0" />
      <div className="grain absolute inset-0" />
    </div>
  );
}

export function AppShell() {
  const { data: session, isPending } = authClient.useSession();
  const location = useLocation();
  const [signingOut, setSigningOut] = useState(false);
  /** Same confirmation the settings page uses, opened from the account menu. */
  const [signOutOpen, setSignOutOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const signedIn = Boolean(session);

  /**
   * Enter-only route transition. Replaying the animation on this container is
   * intentional: keying the Outlet subtree would remount every route, refetch
   * its queries and drop form state. A layout effect starts it before paint,
   * so the new page never flashes at full opacity first. Skipped entirely when
   * the user asks for reduced motion (see `playRise`).
   */
  useLayoutEffect(() => {
    if (contentRef.current) playRise(contentRef.current);
  }, [location.pathname, signedIn]);

  if (isPending) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-16">
        <PageSkeleton />
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const handleSignOut = async () => {
    setSigningOut(true);
    // Clear this device's copies before the session that authorises them goes
    // away. A failure must not keep the user signed in.
    await imageCache.purgeAccount(session.user.id).catch(() => undefined);
    await authClient.signOut();
    window.location.assign("/login");
  };

  const initial = session.user.name?.trim()?.[0]?.toUpperCase() ?? "D";

  return (
    <div className="relative min-h-dvh">
      <ShellBackdrop />
      <LiquidGlassFilter />

      {/* Top-down layout: two floating pills instead of one bar, brand + sections
          on the left, settings and the account on the right, content below.
          No blur band behind the header on purpose: the glass pills need crisp
          content directly underneath, or their backdrop-filter (and the SVG
          refraction) has nothing left to refract and reads as flat grey. */}
      <header className="sticky top-0 z-40 px-3 pt-3 pb-3">
        <div className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-3">
          <div
            className="liquid-glass h-12 min-w-0 pr-2 pl-4"
            style={{ "--lg-radius": "999px", gap: "10px" } as CSSProperties}
          >
            <Brand />

            <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-line" />

            <nav className="flex items-center gap-0.5" aria-label="主导航">
              {NAV_ITEMS.map(({ to, label, icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      "flex h-8 items-center gap-2 rounded-full px-3 text-[13px] transition-colors",
                      // Same white-alpha wash as every other control: 6% reads as
                      // "reachable", 14% claims the slot. Solid neutral steps would
                      // sit darker than the glass pill they live on.
                      isActive
                        ? "bg-neutral-0/[0.14] text-neutral-0"
                        : "text-neutral-450 hover:bg-neutral-0/[0.06] hover:text-neutral-0",
                    )
                  }
                >
                  <HugeiconsIcon
                    icon={icon}
                    aria-hidden
                    className="size-4 max-sm:hidden"
                    strokeWidth={1.6}
                  />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="shrink-0">
            <UserMenu
              name={session.user.name}
              email={session.user.email}
              initial={initial}
              signingOut={signingOut}
              onSignOut={() => setSignOutOpen(true)}
            />
          </div>
        </div>
      </header>

      <main className="min-w-0">
        <div
          ref={contentRef}
          className="mx-auto w-full max-w-6xl px-5 pt-4 pb-14 sm:px-8 md:px-10 md:pt-7 md:pb-16"
        >
          <Outlet />
        </div>
      </main>

      <SignOutDialog
        isOpen={signOutOpen}
        isPending={signingOut}
        onCancel={() => setSignOutOpen(false)}
        onConfirm={() => void handleSignOut()}
      />
    </div>
  );
}
