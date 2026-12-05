import { createBrowserRouter } from "react-router";

import { AdminLayout } from "./AdminLayout";
import { LoginPage } from "./LoginPage";
import { AuditPage } from "./pages/AuditPage";
import { ChangelogPage } from "./pages/ChangelogPage";
import { ContentPage } from "./pages/ContentPage";
import { OverviewPage } from "./pages/OverviewPage";
import { QueuePage } from "./pages/QueuePage";
import { StoragePage } from "./pages/StoragePage";
import { SystemPage } from "./pages/SystemPage";
import { UserDetailPage } from "./pages/UserDetailPage";
import { UsersPage } from "./pages/UsersPage";

/**
 * In production the console is served at the root of `admin.*` (the Worker
 * rewrites every path to `admin.html`). In dev the console lives under `/admin`
 * (`/admin`, `/admin/users`, …) because `vite.config.ts` rewrites that prefix to
 * `admin.html`, so the router needs that prefix to match. Opening the raw
 * `/admin.html` entry in dev is supported too.
 */
const match = /^\/admin(?:\.html)?(?=\/|$)/.exec(window.location.pathname);
const basename = match ? match[0] : "/";

export const router = createBrowserRouter(
  [
    { path: "/login", element: <LoginPage /> },
    {
      path: "/",
      element: <AdminLayout />,
      children: [
        { index: true, element: <OverviewPage /> },
        { path: "users", element: <UsersPage /> },
        { path: "users/:userId", element: <UserDetailPage /> },
        { path: "content", element: <ContentPage /> },
        { path: "queue", element: <QueuePage /> },
        { path: "storage", element: <StoragePage /> },
        { path: "audit", element: <AuditPage /> },
        { path: "changelog", element: <ChangelogPage /> },
        { path: "system", element: <SystemPage /> },
      ],
    },
  ],
  { basename },
);
