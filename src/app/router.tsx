import { createBrowserRouter } from "react-router";

import { AppShell } from "@/app/layouts/AppShell";
import { NotFoundPage } from "@/features/NotFoundPage";
import { AlbumPage } from "@/features/albums/AlbumPage";
import { AlbumsPage } from "@/features/albums/AlbumsPage";
import { NewAlbumPage } from "@/features/albums/NewAlbumPage";
import { AuthPage } from "@/features/auth/AuthPage";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { FeaturedPage } from "@/features/featured/FeaturedPage";
import { AccountDeletionPage } from "@/features/legal/AccountDeletionPage";
import { LegalPage } from "@/features/legal/LegalPage";
import { MomentPage } from "@/features/moments/MomentPage";
import { NewMomentPage } from "@/features/moments/NewMomentPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { TrashPage } from "@/features/settings/TrashPage";

export const router = createBrowserRouter([
  { path: "/login", element: <AuthPage /> },
  // Sign PRD V1.1 merges sign-up into sign-in; the old path stays as an alias.
  { path: "/register", element: <AuthPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/terms", element: <LegalPage kind="terms" /> },
  { path: "/privacy", element: <LegalPage kind="privacy" /> },
  { path: "/account-deletion", element: <AccountDeletionPage /> },
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <FeaturedPage /> },
      { path: "albums", element: <AlbumsPage /> },
      { path: "albums/new", element: <NewAlbumPage /> },
      { path: "albums/:albumId", element: <AlbumPage /> },
      { path: "albums/:albumId/moments/new", element: <NewMomentPage /> },
      { path: "albums/:albumId/moments/:momentId", element: <MomentPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "settings/trash", element: <TrashPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
