import { useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ArrowLeft01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FadeImage } from "@/components/ui/fade-image";
import { LoadMoreSentinel } from "@/components/ui/load-more";
import { PageSkeleton } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { countLabel, formatBytes } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";
import type { TrashItem } from "@shared/types";
import type { TrashRootType } from "@shared/schemas/trash";

const TYPE_LABEL: Record<TrashRootType, string> = {
  album: "相册",
  moment: "瞬间",
  asset: "照片",
};

const cardClass = "overflow-hidden rounded-[20px] border border-line bg-neutral-0/[0.03]";
const chipClass =
  "inline-flex h-9 shrink-0 items-center rounded-full bg-neutral-0/[0.06] px-4 text-[13px] text-neutral-0 transition-colors hover:bg-neutral-0/[0.12] disabled:opacity-45";

function expiryLabel(expiresAt: number): string {
  const days = Math.ceil((expiresAt - Date.now()) / 86_400_000);
  return days <= 0 ? "即将自动清理" : `${days} 天后自动清理`;
}

/** Restores and purges change every surface that counts or shows content. */
async function invalidateAfterTrashChange(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.trash }),
    queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
    queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
    queryClient.invalidateQueries({ queryKey: ["album"] }),
    queryClient.invalidateQueries({ queryKey: ["moment"] }),
  ]);
}

export function TrashPage() {
  const queryClient = useQueryClient();
  const [purgeTarget, setPurgeTarget] = useState<TrashItem | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);

  const trashQuery = useInfiniteQuery({
    queryKey: queryKeys.trash,
    queryFn: ({ pageParam, signal }) => api.trash.list({ cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: ({ signal }) => api.settings.get({ signal }),
  });

  const restoreMutation = useMutation({
    mutationFn: (item: TrashItem) => api.trash.restore(item.type, item.id),
    onSuccess: async (_result, item) => {
      notify(`已恢复「${item.title}」。`);
      await invalidateAfterTrashChange(queryClient);
    },
    // The server message already says why (quota full, parent in trash…).
    onError: (error) => notify(error.message),
  });

  const purgeMutation = useMutation({
    mutationFn: (item: TrashItem) => api.trash.remove(item.type, item.id),
    onSuccess: async (_result, item) => {
      setPurgeTarget(null);
      notify(`已永久删除「${item.title}」。`);
      await invalidateAfterTrashChange(queryClient);
    },
    onError: (error) => {
      setPurgeTarget(null);
      notify(error.message);
    },
  });

  const emptyMutation = useMutation({
    mutationFn: async () => {
      // The server bounds each call; keep going until nothing is left.
      for (let round = 0; round < 100; round += 1) {
        const result = await api.trash.empty();
        if (result.remaining === 0) return result;
      }
      throw new Error("回收站内容过多，请稍后再试。");
    },
    onSuccess: async () => {
      setEmptyOpen(false);
      notify("回收站已清空。");
      await invalidateAfterTrashChange(queryClient);
    },
    onError: (error) => {
      setEmptyOpen(false);
      notify(error.message);
    },
  });

  if (trashQuery.isPending) return <PageSkeleton />;

  if (trashQuery.error) {
    return (
      <ErrorState
        title="回收站没能加载出来。"
        message={trashQuery.error.message}
        onRetry={() => void trashQuery.refetch()}
      />
    );
  }

  const items = trashQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const trashStats = settingsQuery.data?.storage;
  const itemCount = trashStats?.trashItemCount ?? items.length;

  return (
    <div className="motion-fade space-y-8">
      <Link
        to="/settings"
        className="inline-flex items-center gap-1.5 text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
      >
        <HugeiconsIcon icon={ArrowLeft01FreeIcons} aria-hidden className="size-4" />
        个人设置
      </Link>

      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-[30px] leading-tight font-medium tracking-tight sm:text-[34px]">
            回收站
          </h1>
          <p className="mt-2 text-[13px] text-neutral-450">
            删除的内容在这里保留 7 天，到期自动永久清理；期间可以随时恢复。
          </p>
        </div>
        {itemCount > 0 ? (
          <button
            type="button"
            className={chipClass}
            disabled={emptyMutation.isPending}
            onClick={() => setEmptyOpen(true)}
          >
            清空回收站
          </button>
        ) : null}
      </header>

      {items.length === 0 ? (
        <EmptyState
          title="回收站是空的。"
          description="删除的相册、瞬间和照片会在这里保留 7 天，期间可以随时恢复。"
        />
      ) : (
        <>
          <p className="text-[11px] text-neutral-450">
            {countLabel(itemCount, "项")}
            {trashStats ? ` · ${formatBytes(trashStats.trashBytes)}` : ""} ·
            按删除时间排序 · 回收站不占用存储额度
          </p>
          <ul className={`${cardClass} rule-inset`}>
            {items.map((item) => {
              const restoring =
                restoreMutation.isPending && restoreMutation.variables?.id === item.id;
              const purging =
                purgeMutation.isPending && purgeMutation.variables?.id === item.id;
              return (
                <li
                  key={`${item.type}-${item.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4"
                >
                  <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-neutral-0/[0.05]">
                    {item.thumbnailUrl ? (
                      <FadeImage
                        src={item.thumbnailUrl}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-[14px] text-neutral-0">{item.title}</p>
                    <p className="mt-1 text-[12px] text-neutral-450">
                      {TYPE_LABEL[item.type]}
                      {item.type === "album" && item.momentCount > 0
                        ? ` · ${countLabel(item.momentCount, "个瞬间")}`
                        : ""}
                      {item.type !== "asset"
                        ? ` · ${countLabel(item.photoCount, "张照片")}`
                        : ""}
                      {" · "}
                      {formatBytes(item.bytes)} · {expiryLabel(item.expiresAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      className={chipClass}
                      disabled={restoring || purging}
                      onClick={() => restoreMutation.mutate(item)}
                    >
                      {restoring ? "恢复中…" : "恢复"}
                    </button>
                    <button
                      type="button"
                      className={chipClass}
                      disabled={restoring || purging}
                      onClick={() => setPurgeTarget(item)}
                    >
                      永久删除
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <LoadMoreSentinel
            active={Boolean(trashQuery.hasNextPage) && !trashQuery.isFetchingNextPage}
            onVisible={() => void trashQuery.fetchNextPage()}
          />
        </>
      )}

      <ConfirmDialog
        isOpen={purgeTarget !== null}
        title={`永久删除「${purgeTarget?.title ?? ""}」？`}
        body={
          <>
            {purgeTarget?.type === "album"
              ? `这本相册、其中的 ${countLabel(purgeTarget.momentCount, "个瞬间")}和 ${countLabel(purgeTarget.photoCount, "张照片")}将被永久删除。`
              : purgeTarget?.type === "moment"
                ? `这个瞬间和其中的 ${countLabel(purgeTarget.photoCount, "张照片")}将被永久删除。`
                : "这张照片将被永久删除。"}
            永久删除后无法恢复。
          </>
        }
        confirmLabel="永久删除"
        pendingLabel="正在删除…"
        isPending={purgeMutation.isPending}
        onCancel={() => setPurgeTarget(null)}
        onConfirm={() => purgeTarget && purgeMutation.mutate(purgeTarget)}
      />

      <ConfirmDialog
        isOpen={emptyOpen}
        title="清空回收站？"
        body={`回收站中的 ${countLabel(itemCount, "项")}内容将被永久删除，无法恢复。`}
        confirmLabel="清空回收站"
        pendingLabel="正在清空…"
        isPending={emptyMutation.isPending}
        onCancel={() => setEmptyOpen(false)}
        onConfirm={() => emptyMutation.mutate()}
      />
    </div>
  );
}
