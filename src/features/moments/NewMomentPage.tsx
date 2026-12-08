import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft01FreeIcons, ImageAdd01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Spinner } from "@heroui/react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { Button } from "@/components/ui/button";
import { EventDatePicker } from "@/components/ui/event-date-picker";
import { formatBytes } from "@/lib/format";
import { isSupportedImage } from "@/lib/photo-conversion";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";
import {
  createUploadItems,
  uploadPhotos,
  type UploadItem,
} from "@/services/upload-client";
import {
  DESCRIPTION_MAX_UNITS,
  TITLE_MAX_UNITS,
  displayLimitMessage,
  truncateToDisplayLimit,
} from "@shared/schemas/text";

const labelClass = "text-[11px] tracking-[0.18em] text-neutral-450 uppercase";

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function NewMomentPage() {
  const { albumId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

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
    const selected = Array.from(event.target.files ?? []);
    const files = selected.filter(isSupportedImage);
    if (files.length < selected.length) {
      setError("只支持照片文件，其他类型已经跳过。");
    }
    setItems((current) => [
      ...current,
      ...createUploadItems(files, (id, previewUrl) =>
        patchItem(id, { previewUrl }),
      ),
    ]);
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
      setError("名称和发生日期都要填。");
      return;
    }
    if (items.length === 0) {
      setError("至少放一张照片，才能发布这个瞬间。");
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
            ? "没有照片上传成功。检查失败的文件后再试一次。"
            : "至少放一张照片，才能发布这个瞬间。",
        );
        return;
      }

      await api.moments.publish(momentId);
      // A new moment changes the album's counts, cover stack and timeline; the
      // album page now trusts its cached summary, so refresh it explicitly.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.album(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albumTimeline(albumId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
      ]);
      navigate(`/albums/${albumId}/moments/${momentId}`, { replace: true });
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "出了点问题，请再试一次。",
      );
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        to={`/albums/${albumId}`}
        className="inline-flex items-center gap-1.5 text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
      >
        <HugeiconsIcon icon={ArrowLeft01FreeIcons} aria-hidden className="size-4" />
        返回相册
      </Link>

      <h1 className="mt-6 text-4xl leading-[1.08]">新建一个瞬间。</h1>
      <p className="mt-3 text-[13px] leading-relaxed text-neutral-450">
        一件事，一个日期。照片存好之后，这个瞬间就会出现在时间线上。
      </p>

      <form
        className="mt-9 space-y-6 rounded-[26px] border border-line bg-neutral-0/[0.03] p-6 sm:p-7"
        onSubmit={handleSubmit}
      >
        <label className="block">
          <span className={labelClass}>名称</span>
          <input
            value={title}
            onChange={(event) =>
              setTitle(truncateToDisplayLimit(event.target.value, TITLE_MAX_UNITS))
            }
            required
            placeholder="海边的一天"
            className="field-surface mt-2.5 h-14 w-full rounded-full px-5 text-[15px] text-neutral-0 outline-none placeholder:text-neutral-450"
          />
          <span className="mt-2 block text-[11px] text-neutral-450">
            {displayLimitMessage("名称", TITLE_MAX_UNITS)}
          </span>
        </label>

        <div>
          <span className={labelClass}>发生日期</span>
          <EventDatePicker
            className="mt-2.5"
            value={eventDate}
            onChange={setEventDate}
            disabled={working}
          />
        </div>

        <label className="block">
          <span className={labelClass}>描述 · 选填</span>
          <textarea
            value={description}
            onChange={(event) =>
              setDescription(
                truncateToDisplayLimit(event.target.value, DESCRIPTION_MAX_UNITS),
              )
            }
            rows={3}
            placeholder="临时起意，去了趟海边。"
            className="field-surface mt-2.5 w-full resize-none rounded-[22px] px-5 py-3.5 text-sm leading-relaxed text-neutral-0 outline-none placeholder:text-neutral-450"
          />
          <span className="mt-2 block text-[11px] text-neutral-450">
            {displayLimitMessage("描述", DESCRIPTION_MAX_UNITS)}
          </span>
        </label>

        <div>
          <span className={labelClass}>照片</span>
          <label className="mt-3 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[22px] border border-dashed border-bone-a300 bg-neutral-0/[0.02] px-6 py-10 text-center transition-colors hover:border-neutral-450 hover:bg-neutral-0/[0.04]">
            <HugeiconsIcon
              icon={ImageAdd01FreeIcons}
              size={24}
              strokeWidth={1.4}
              aria-hidden
              className="text-neutral-450"
            />
            <span className="text-sm text-neutral-0">选择照片</span>
            <span className="text-[11px] leading-relaxed text-neutral-450">
              JPEG · PNG · WebP · AVIF · HEIC，单张不超过 50 MB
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
                  className="motion-rise-sm flex items-center gap-4 rounded-2xl border border-line bg-neutral-0/[0.03] p-2.5 pr-3"
                >
                  <img
                    src={item.previewUrl}
                    alt=""
                    className="size-14 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{item.file.name}</p>
                    <p className="text-[11px] text-neutral-450">
                      {formatBytes(item.file.size)} ·{" "}
                      {item.status === "uploaded"
                        ? "已上传"
                        : item.status === "failed"
                          ? (item.error ?? "上传失败")
                          : item.status === "uploading"
                            ? `${item.progress}%`
                            : "排队中"}
                    </p>
                    {item.status === "uploading" ? (
                      <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-neutral-0/10">
                        <div
                          className="h-full bg-neutral-0 transition-[width] duration-150 ease-linear motion-reduce:transition-none"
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
                      className="text-[11px] text-neutral-450 transition-colors hover:text-neutral-0"
                    >
                      移除
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="text-[13px] text-red-300">
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-4">
          <Button type="submit" variant="inverse" size="lg" disabled={working}>
            {working ? (
              <>
                <Spinner size="sm" color="current" aria-hidden />
                保存中…
              </>
            ) : (
              "发布瞬间"
            )}
          </Button>
          <Link
            to={`/albums/${albumId}`}
            className="text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
          >
            取消
          </Link>
        </div>
      </form>
    </div>
  );
}
