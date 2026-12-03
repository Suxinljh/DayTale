import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { api } from "@/services/api-client";

export function NewAlbumPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const createAlbum = useMutation({
    mutationFn: () => api.albums.create({ title, description: description || undefined }),
    onSuccess: async (album) => {
      await queryClient.invalidateQueries({ queryKey: ["albums"] });
      navigate(`/albums/${album.id}`, { replace: true });
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) return;
    createAlbum.mutate();
  };

  return (
    <div className="mx-auto max-w-xl">
      <Link to="/albums" className="text-sm text-muted hover:text-ink">
        ← Back to albums
      </Link>

      <h1 className="mt-6 text-4xl">A new album.</h1>
      <p className="mt-2 text-sm text-muted">
        A title is all you need. You can add a cover once there are photos inside.
      </p>

      <form className="mt-10 space-y-8" onSubmit={handleSubmit}>
        <label className="block">
          <span className="text-xs tracking-[0.14em] text-muted uppercase">Title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            maxLength={120}
            autoFocus
            placeholder="Our 2025"
            className="mt-2 h-12 w-full border-b border-line bg-transparent font-display text-2xl outline-none placeholder:text-line focus:border-ink"
          />
        </label>

        <label className="block">
          <span className="text-xs tracking-[0.14em] text-muted uppercase">
            Description · optional
          </span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="A year of small adventures."
            className="mt-2 w-full resize-none border-b border-line bg-transparent py-2 text-sm leading-relaxed outline-none placeholder:text-line focus:border-ink"
          />
        </label>

        {createAlbum.error ? (
          <p role="alert" className="text-sm text-red-700">
            {createAlbum.error.message}
          </p>
        ) : null}

        <div className="flex items-center gap-4">
          <Button type="submit" size="lg" disabled={createAlbum.isPending || !title.trim()}>
            {createAlbum.isPending ? "Creating…" : "Create album"}
          </Button>
          <Link to="/albums" className="text-sm text-muted hover:text-ink">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
