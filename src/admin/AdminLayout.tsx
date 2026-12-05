import { useQueryClient } from "@tanstack/react-query";
import { NavLink, Outlet, useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "概览", end: true },
  { to: "/users", label: "用户" },
  { to: "/content", label: "内容" },
  { to: "/queue", label: "清理任务" },
  { to: "/storage", label: "存储对账" },
  { to: "/audit", label: "审计日志" },
  { to: "/changelog", label: "更新日志" },
  { to: "/system", label: "系统" },
];

export function AdminLayout() {
  const { data: session, isPending } = authClient.useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  if (isPending) {
    return (
      <div className="grid min-h-screen place-items-center text-muted">校验会话…</div>
    );
  }

  if (!session?.user) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="w-full max-w-sm rounded-[20px] border border-line bg-neutral-0/[0.03] p-8 text-center">
          <h1 className="font-display text-[22px] text-ink">需要登录</h1>
          <p className="mt-2 text-[13px] text-muted">管理台使用独立的登录会话。</p>
          <Button className="mt-6 w-full" onClick={() => navigate("/login")}>
            去登录
          </Button>
        </div>
      </div>
    );
  }

  const signOut = async () => {
    await authClient.signOut();
    queryClient.clear();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="mx-auto flex max-w-[1240px] gap-8 px-6 py-8">
        <aside className="sticky top-8 hidden h-[calc(100dvh-4rem)] w-[180px] shrink-0 flex-col md:flex">
          <div className="mb-8 shrink-0">
            <p className="font-display text-[20px] leading-none">DayTale</p>
            <p className="mt-2 text-[11px] uppercase tracking-[0.18em] text-muted">
              Admin
            </p>
          </div>

          <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "rounded-lg px-3 py-2 text-[13px] transition-colors",
                    isActive
                      ? "bg-neutral-0/[0.08] text-ink"
                      : "text-muted hover:bg-neutral-0/[0.04] hover:text-ink",
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Account block sits at the viewport bottom: the column is viewport
              height and the nav above it is the only scrollable part. */}
          <div className="mt-4 shrink-0 border-t border-line pt-4">
            <p className="truncate text-[12px] text-muted">{session.user.email}</p>
            <button
              type="button"
              onClick={signOut}
              className="mt-2 text-[12px] text-muted transition-colors hover:text-ink"
            >
              退出登录
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="mb-6 flex items-center justify-between md:hidden">
            <p className="font-display text-[18px]">DayTale Admin</p>
            <button type="button" onClick={signOut} className="text-[12px] text-muted">
              退出
            </button>
          </div>
          <div className="mb-6 flex gap-2 overflow-x-auto md:hidden">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "whitespace-nowrap rounded-full px-3 py-1.5 text-[12px]",
                    isActive ? "bg-neutral-0/[0.1] text-ink" : "text-muted",
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
