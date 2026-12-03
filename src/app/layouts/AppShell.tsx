import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useState } from "react";
import { BookOpen, LogOut, Settings, Sparkles } from "lucide-react";

import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { PageSkeleton } from "@/components/ui/skeleton";

const NAV_ITEMS = [
  { to: "/", label: "Featured", icon: Sparkles, end: true },
  { to: "/albums", label: "Albums", icon: BookOpen, end: false },
  { to: "/settings", label: "Settings", icon: Settings, end: false },
];

function Brand() {
  return (
    <NavLink to="/" className="font-display text-2xl tracking-tight">
      DayTale
    </NavLink>
  );
}

export function AppShell() {
  const { data: session, isPending } = authClient.useSession();
  const location = useLocation();
  const [signingOut, setSigningOut] = useState(false);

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
    await authClient.signOut();
    window.location.assign("/login");
  };

  const initial = session.user.name?.trim()?.[0]?.toUpperCase() ?? "D";

  return (
    <div className="min-h-dvh md:flex">
      <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-line px-6 py-8 md:flex">
        <div>
          <Brand />
          <p className="mt-1 text-xs text-muted">Every day has a story.</p>

          <nav className="mt-10 flex flex-col gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive ? "bg-ink text-paper" : "text-muted hover:bg-line/40 hover:text-ink",
                  )
                }
              >
                <Icon aria-hidden className="size-4" strokeWidth={1.6} />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-3 border-t border-line pt-5">
          <span className="flex size-9 items-center justify-center rounded-full bg-accent-soft text-sm text-accent">
            {initial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{session.user.name}</p>
            <p className="truncate text-xs text-muted">{session.user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            aria-label="Sign out"
            className="text-muted transition-colors hover:text-ink disabled:opacity-40"
          >
            <LogOut aria-hidden className="size-4" strokeWidth={1.6} />
          </button>
        </div>
      </aside>

      <header className="flex items-center justify-between border-b border-line px-5 py-4 md:hidden">
        <Brand />
        <nav className="flex items-center gap-4 text-xs text-muted">
          {NAV_ITEMS.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => (isActive ? "text-ink" : "hover:text-ink")}
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 md:px-10 md:py-14">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
