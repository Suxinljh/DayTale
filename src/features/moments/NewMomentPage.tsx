import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/format";
import { api } from "@/services/api-client";
import {
  createUploadItems,
  uploadPhotos,
  type UploadItem,
} from "@/services/upload-client";

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function NewMomentPage() {
  const { albumId = "" } = useParams();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [eventDate, setEventDate] = useState(localToday);
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<UploadItem[]>([]);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const itemsRef = useRef<UploadItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).filter((file) =>
      file.type.startsWith("image/"),
    );
    setItems((current) => [...current, ...createUploadItems(files)]);
    event.target.value = "";
  };

  const patchItem = (id: string, patch: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!title.trim() || !eventDate) {
      setError("A title and an event date are required.");
      return;
    }
    if (items.length === 0) {
      setError("Add at least one photo to publish this moment.");
      return;
    }

    setWorking(true);

    try {
      const { momentId } = await api.albums.createDraft(albumId, {
        title: title.trim(),
        eventDate,
        description: description.trim() || undefined,
      });

      const { uploaded, failed } = await uploadPhotos(momentId, items, patchItem);

      if (uploaded === 0) {
        setError(
          failed > 0
            ? "No photos finished uploading. Check the failed files and try again."
            : "Add at least one photo to publish this moment.",
        );
        return;
      }

      await api.moments.publish(momentId);
      navigate(`/albums/${albumId}/moments/${momentId}`, { replace: true });
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Something went wrong.",
      );
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <Link to={`/albums/${albumId}`} className="text-sm text-muted hover:text-ink">
        ← Back to album
      </Link>

      <h1 className="mt-6 text-4xl">A new moment.</h1>
      <p className="mt-2 text-sm text-muted">
        One event, one date. The moment joins the timeline as soon as its photos are
        safely stored.
      </p>

      <form className="mt-10 space-y-8" onSubmit={handleSubmit}>
        <label className="block">
          <span className="text-xs tracking-[0.14em] text-muted uppercase">Title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            maxLength={120}
            placeholder="A day by the sea"
            className="mt-2 h-11 w-full border-b border-line bg-transparent text-lg outline-none placeholder:text-line focus:border-ink"
          />
        </label>

        <label className="block">
          <span className="text-xs tracking-[0.14em] text-muted uppercase">
            Event date
          </span>
          <input
            type="date"
            value={eventDate}
            onChange={(event) => setEventDate(event.target.value)}
            required
            className="mt-2 h-11 w-full border-b border-line bg-transparent text-sm outline-none focus:border-ink"
          />
        </label>

        <label className="block">
          <span className="text-xs tracking-[0.14em] text-muted uppercase">
            Description · optional
          </span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="We decided to visit the beach."
            className="mt-2 w-full resize-none border-b border-line bg-transparent py-2 text-sm leading-relaxed outline-none placeholder:text-line focus:border-ink"
          />
        </label>

        <div>
          <span className="text-xs tracking-[0.14em] text-muted uppercase">Photos</span>
          <label className="mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 border border-dashed border-line bg-paper-raised px-6 py-10 text-center transition-colors hover:border-ink/40">
            <span className="text-sm">Choose photos</span>
            <span className="text-xs text-muted">
              JPEG · PNG · WebP · AVIF · HEIC — up to 50 MB each
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={handleFiles}
              disabled={working}
            />
          </label>

          {items.length > 0 ? (
            <ul className="mt-6 space-y-3">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-4 border-b border-line pb-3"
                >
                  <img
                    src={item.previewUrl}
                    alt=""
                    className="size-14 shrink-0 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{item.file.name}</p>
                    <p className="text-xs text-muted">
                      {formatBytes(item.file.size)} ·{" "}
                      {item.status === "uploaded"
                        ? "uploaded"
                        : item.status === "failed"
                          ? (item.error ?? "failed")
                          : item.status === "uploading"
                            ? `${item.progress}%`
                            : "queued"}
                    </p>
                    {item.status === "uploading" ? (
                      <div className="mt-2 h-0.5 w-full bg-line">
                        <div
                          className="h-full bg-accent transition-[width]"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    ) : null}
                  </div>
                  {!working ? (
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(item.previewUrl);
                        setItems((current) =>
                          current.filter((candidate) => candidate.id !== item.id),
                        );
                      }}
                      className="text-xs text-muted hover:text-ink"
                    >
                      Remove
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-4">
          <Button type="submit" size="lg" disabled={working}>
            {working ? "Saving…" : "Publish moment"}
          </Button>
          <Link to={`/albums/${albumId}`} className="text-sm text-muted hover:text-ink">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
