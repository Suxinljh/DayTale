import { ArrowLeft01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Spinner } from "@heroui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { api } from "@/services/api-client";
import {
  DESCRIPTION_MAX_UNITS,
  TITLE_MAX_UNITS,
  displayLimitMessage,
  truncateToDisplayLimit,
} from "@shared/schemas/text";

const labelClass = "text-[11px] tracking-[0.18em] text-neutral-450 uppercase";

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
    <div className="mx-auto max-w-2xl">
      <Link
        to="/albums"
        className="inline-flex items-center gap-1.5 text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
      >
        <HugeiconsIcon icon={ArrowLeft01FreeIcons} aria-hidden className="size-4" />
        返回相册
      </Link>

      <h1 className="mt-6 text-4xl leading-[1.08]">新建一本相册。</h1>
      <p className="mt-3 text-[13px] leading-relaxed text-neutral-450">
        有个名字就够了。等里面有了照片，再设封面也不迟。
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
            autoFocus
            placeholder="我们的 2025"
            className="field-surface mt-2.5 h-14 w-full rounded-full px-5 font-display text-[22px] text-neutral-0 outline-none placeholder:text-neutral-450"
          />
          <span className="mt-2 block text-[11px] text-neutral-450">
            {displayLimitMessage("名称", TITLE_MAX_UNITS)}
          </span>
        </label>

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
            placeholder="一整年的小小冒险。"
            className="field-surface mt-2.5 w-full resize-none rounded-[22px] px-5 py-3.5 text-sm leading-relaxed text-neutral-0 outline-none placeholder:text-neutral-450"
          />
          <span className="mt-2 block text-[11px] text-neutral-450">
            {displayLimitMessage("描述", DESCRIPTION_MAX_UNITS)}
          </span>
        </label>

        {createAlbum.error ? (
          <p role="alert" className="text-[13px] text-red-300">
            {createAlbum.error.message}
          </p>
        ) : null}

        <div className="flex items-center gap-4 pt-1">
          <Button
            type="submit"
            variant="inverse"
            size="lg"
            disabled={createAlbum.isPending || !title.trim()}
          >
            {createAlbum.isPending ? (
              <>
                <Spinner size="sm" color="current" aria-hidden />
                创建中…
              </>
            ) : (
              "创建相册"
            )}
          </Button>
          <Link
            to="/albums"
            className="text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
          >
            取消
          </Link>
        </div>
      </form>
    </div>
  );
}
