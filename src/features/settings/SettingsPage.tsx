import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { formatBytes, pluralize } from "@/lib/format";
import { api } from "@/services/api-client";

export function SettingsPage() {
  const { data: session } = authClient.useSession();
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });
  const albumsQuery = useQuery({ queryKey: ["albums"], queryFn: api.albums.list });

  const updateFeatured = useMutation({
    mutationFn: (featuredAlbumId: string | null) =>
      api.settings.update({ featuredAlbumId }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["settings"] }),
        queryClient.invalidateQueries({ queryKey: ["albums"] }),
      ]);
    },
  });

  if (settingsQuery.isPending) return <PageSkeleton />;

  if (settingsQuery.error || !settingsQuery.data) {
    return (
      <ErrorState
        title="Settings unavailable."
        message={settingsQuery.error?.message}
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  const settings = settingsQuery.data;
  const albums = albumsQuery.data ?? [];

  return (
    <div className="max-w-2xl space-y-14">
      <header>
        <p className="text-xs tracking-[0.2em] text-muted uppercase">Settings</p>
        <h1 className="mt-2 text-4xl sm:text-5xl">Your account.</h1>
      </header>

      <section className="space-y-5">
        <h2 className="text-2xl">Profile</h2>
        <dl className="divide-y divide-line border-y border-line text-sm">
          <div className="flex items-center justify-between gap-6 py-4">
            <dt className="text-muted">Name</dt>
            <dd>{session?.user.name}</dd>
          </div>
          <div className="flex items-center justify-between gap-6 py-4">
            <dt className="text-muted">Email</dt>
            <dd className="truncate">{session?.user.email}</dd>
          </div>
        </dl>
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl">Preferences</h2>
        <label className="block text-sm">
          <span className="text-muted">Featured album</span>
          <select
            value={settings.featuredAlbumId ?? ""}
            onChange={(event) =>
              updateFeatured.mutate(event.target.value ? event.target.value : null)
            }
            disabled={updateFeatured.isPending || albums.length === 0}
            className="mt-2 h-11 w-full border-b border-line bg-transparent text-sm outline-none focus:border-ink disabled:opacity-50"
          >
            <option value="">Automatic — most recently updated</option>
            {albums.map((album) => (
              <option key={album.id} value={album.id}>
                {album.title}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted">
          The featured album is what you see first when you open DayTale.
        </p>
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl">Storage</h2>
        <dl className="divide-y divide-line border-y border-line text-sm">
          <div className="flex items-center justify-between gap-6 py-4">
            <dt className="text-muted">Photos</dt>
            <dd>{pluralize(settings.storage.photoCount, "photo")}</dd>
          </div>
          <div className="flex items-center justify-between gap-6 py-4">
            <dt className="text-muted">Used space</dt>
            <dd>{formatBytes(settings.storage.bytesUsed)}</dd>
          </div>
          <div className="flex items-center justify-between gap-6 py-4">
            <dt className="text-muted">Albums</dt>
            <dd>{albums.length}</dd>
          </div>
        </dl>
      </section>

      <section className="space-y-4">
        <h2 className="text-2xl">Account</h2>
        <button
          type="button"
          onClick={async () => {
            await authClient.signOut();
            window.location.assign("/login");
          }}
          className="rounded-full border border-line px-5 py-2.5 text-sm text-muted transition-colors hover:border-ink/40 hover:text-ink"
        >
          Sign out
        </button>
      </section>
    </div>
  );
}
