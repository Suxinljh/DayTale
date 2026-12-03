import { createBrowserRouter } from "react-router";

import { AppShell } from "@/app/layouts/AppShell";
import { NotFoundPage } from "@/features/NotFoundPage";
import { AlbumPage } from "@/features/albums/AlbumPage";
import { AlbumsPage } from "@/features/albums/AlbumsPage";
import { NewAlbumPage } from "@/features/albums/NewAlbumPage";
import { AuthPage } from "@/features/auth/AuthPage";
import { FeaturedPage } from "@/features/featured/FeaturedPage";
import { MomentPage } from "@/features/moments/MomentPage";
import { NewMomentPage } from "@/features/moments/NewMomentPage";
import { SettingsPage } from "@/features/settings/SettingsPage";

export const router = createBrowserRouter([
  { path: "/login", element: <AuthPage mode="login" /> },
  { path: "/register", element: <AuthPage mode="register" /> },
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
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
