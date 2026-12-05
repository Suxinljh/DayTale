import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/error-state";
import { notify } from "@/components/ui/toast";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

import { adminApi } from "../api";
import {
  actionClass,
  dangerActionClass,
  LoadMore,
  Panel,
  Pill,
  Table,
  Td,
} from "../components/ui";

type Target =
  | { kind: "album"; id: string; title: string; deleted: boolean }
  | { kind: "moment"; id: string; title: string; deleted: boolean }
  | { kind: "asset"; id: string; title: string; deleted: boolean };

function formatDate(ms: number | null): string {
  return ms ? new Date(ms).toLocaleString("zh-CN", { hour12: false }) : "—";
}

export function ContentPage() {
  const queryClient = useQueryClient();
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [album, setAlbum] = useState<{ id: string; title: string } | null>(null);
  const [moment, setMoment] = useState<{ id: string; title: string } | null>(null);
  const [target, setTarget] = useState<Target | null>(null);

  const albums = useInfiniteQuery({
    queryKey: ["admin", "content", "albums", includeDeleted],
    queryFn: ({ pageParam, signal }) =>
      adminApi.albums({ includeDeleted, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const moments = useInfiniteQuery({
    queryKey: ["admin", "content", "moments", album?.id, includeDeleted],
    queryFn: ({ pageParam, signal }) =>
      adminApi.moments(
        { albumId: album?.id ?? "", includeDeleted, cursor: pageParam },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(album),
  });

  const assets = useInfiniteQuery({
    queryKey: ["admin", "content", "assets", moment?.id, includeDeleted],
    queryFn: ({ pageParam, signal }) =>
      adminApi.assets(
        { momentId: moment?.id ?? "", includeDeleted, cursor: pageParam },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(moment),
  });

  const apply = {
    onSuccess: () => {
      notify("已提交。");
      setTarget(null);
      queryClient.invalidateQueries({ queryKey: ["admin", "content"] });
    },
    onError: (error: unknown) =>
      notify(error instanceof Error ? error.message : "操作失败"),
  };

  const remove = useMutation({
    mutationFn: async (item: Target) => {
      if (item.kind === "album") return adminApi.deleteAlbum(item.id);
      if (item.kind === "moment") return adminApi.deleteMoment(item.id);
      return adminApi.deleteAsset(item.id);
    },
    ...apply,
  });

  const restore = useMutation({
    mutationFn: async (item: Target) => {
      if (item.kind === "album") return adminApi.restoreAlbum(item.id);
      if (item.kind === "moment") return adminApi.restoreMoment(item.id);
      return adminApi.restoreAsset(item.id);
    },
    ...apply,
  });

  const albumItems = albums.data?.pages.flatMap((page) => page.items) ?? [];
  const momentItems = moments.data?.pages.flatMap((page) => page.items) ?? [];
  const assetItems = assets.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-none">内容</h1>
          <p className="mt-2 text-[12px] text-muted">
            跨用户浏览相册 / 瞬间 / 照片，下架走与用户侧相同的软删链路。
          </p>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-muted">
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(event) => setIncludeDeleted(event.target.checked)}
          />
          显示已删除
        </label>
      </div>

      <Panel title={`相册（${albumItems.length}）`}>
        {albums.isPending ? (
          <p className="px-5 py-8 text-[12px] text-muted">加载中…</p>
        ) : albums.error ? (
          <ErrorState message={albums.error.message} onRetry={() => albums.refetch()} />
        ) : (
          <>
            <Table
              head={["相册", "归属", "瞬间", "照片", "创建时间", "状态", ""]}
              empty={albumItems.length === 0}
            >
              {albumItems.map((item) => (
                <tr
                  key={item.id}
                  className={cn(album?.id === item.id && "bg-neutral-0/[0.05]")}
                >
                  <Td>
                    <button
                      type="button"
                      className="text-left text-ink hover:underline"
                      onClick={() => {
                        setAlbum({ id: item.id, title: item.title });
                        setMoment(null);
                      }}
                    >
                      {item.title || "（无标题）"}
                    </button>
                  </Td>
                  <Td className="text-[12px]">{item.userEmail}</Td>
                  <Td>{item.momentCount}</Td>
                  <Td>{item.photoCount}</Td>
                  <Td>{formatDate(item.createdAt)}</Td>
                  <Td>
                    {item.deletedAt ? (
                      <Pill tone="danger">已删除</Pill>
                    ) : (
                      <Pill tone="ok">正常</Pill>
                    )}
                  </Td>
                  <Td>
                    <button
                      type="button"
                      className={item.deletedAt ? actionClass : dangerActionClass}
                      onClick={() =>
                        setTarget({
                          kind: "album",
                          id: item.id,
                          title: item.title,
                          deleted: Boolean(item.deletedAt),
                        })
                      }
                    >
                      {item.deletedAt ? "恢复" : "下架"}
                    </button>
                  </Td>
                </tr>
              ))}
            </Table>
            <LoadMore
              hasMore={Boolean(albums.hasNextPage)}
              busy={albums.isFetchingNextPage}
              onClick={() => albums.fetchNextPage()}
            />
          </>
        )}
      </Panel>

      {album ? (
        <Panel
          title={`${album.title || "（无标题）"} · 瞬间`}
          actions={
            <button type="button" className={actionClass} onClick={() => setAlbum(null)}>
              收起
            </button>
          }
        >
          {moments.isPending ? (
            <p className="px-5 py-8 text-[12px] text-muted">加载中…</p>
          ) : (
            <>
              <Table
                head={["瞬间", "日期", "照片", "状态", "创建时间", ""]}
                empty={momentItems.length === 0}
              >
                {momentItems.map((item) => (
                  <tr
                    key={item.id}
                    className={cn(moment?.id === item.id && "bg-neutral-0/[0.05]")}
                  >
                    <Td>
                      <button
                        type="button"
                        className="text-left text-ink hover:underline"
                        onClick={() => setMoment({ id: item.id, title: item.title })}
                      >
                        {item.title || "（无标题）"}
                      </button>
                    </Td>
                    <Td>{item.eventDate}</Td>
                    <Td>{item.photoCount}</Td>
                    <Td>
                      {item.deletedAt ? (
                        <Pill tone="danger">已删除</Pill>
                      ) : (
                        <Pill tone={item.status === "active" ? "ok" : "warn"}>
                          {item.status}
                        </Pill>
                      )}
                    </Td>
                    <Td>{formatDate(item.createdAt)}</Td>
                    <Td>
                      <button
                        type="button"
                        className={item.deletedAt ? actionClass : dangerActionClass}
                        onClick={() =>
                          setTarget({
                            kind: "moment",
                            id: item.id,
                            title: item.title,
                            deleted: Boolean(item.deletedAt),
                          })
                        }
                      >
                        {item.deletedAt ? "恢复" : "下架"}
                      </button>
                    </Td>
                  </tr>
                ))}
              </Table>
              <LoadMore
                hasMore={Boolean(moments.hasNextPage)}
                busy={moments.isFetchingNextPage}
                onClick={() => moments.fetchNextPage()}
              />
            </>
          )}
        </Panel>
      ) : null}

      {moment ? (
        <Panel
          title={`${moment.title || "（无标题）"} · 照片`}
          actions={
            <button type="button" className={actionClass} onClick={() => setMoment(null)}>
              收起
            </button>
          }
        >
          {assets.isPending ? (
            <p className="px-5 py-8 text-[12px] text-muted">加载中…</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-3 lg:grid-cols-4">
                {assetItems.map((item) => (
                  <figure
                    key={item.id}
                    className="overflow-hidden rounded-[12px] border border-line"
                  >
                    <div className="aspect-square bg-neutral-0/[0.04]">
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.filename}
                          loading="lazy"
                          className={cn(
                            "h-full w-full object-cover",
                            item.deletedAt && "opacity-40 grayscale",
                          )}
                        />
                      ) : null}
                    </div>
                    <figcaption className="px-3 py-2 text-[11px] text-muted">
                      <p className="truncate text-ink">{item.filename}</p>
                      <p className="mt-1 flex items-center justify-between">
                        <span>{formatBytes(item.size)}</span>
                        <button
                          type="button"
                          className={item.deletedAt ? actionClass : dangerActionClass}
                          onClick={() =>
                            setTarget({
                              kind: "asset",
                              id: item.id,
                              title: item.filename,
                              deleted: Boolean(item.deletedAt),
                            })
                          }
                        >
                          {item.deletedAt ? "恢复" : "下架"}
                        </button>
                      </p>
                    </figcaption>
                  </figure>
                ))}
              </div>
              {assetItems.length === 0 ? (
                <p className="px-5 py-8 text-[12px] text-muted">暂无照片</p>
              ) : null}
              <LoadMore
                hasMore={Boolean(assets.hasNextPage)}
                busy={assets.isFetchingNextPage}
                onClick={() => assets.fetchNextPage()}
              />
            </>
          )}
        </Panel>
      ) : null}

      <ConfirmDialog
        isOpen={Boolean(target)}
        title={target?.deleted ? "恢复内容" : "下架内容"}
        body={
          target
            ? target.deleted
              ? `恢复「${target.title || "（无标题）"}」及其未清理的文件？若对象已被物理清理则无法恢复。`
              : `下架「${target.title || "（无标题）"}」？内容立即对用户不可见，物理文件由 cron 异步清理。`
            : null
        }
        confirmLabel={target?.deleted ? "确认恢复" : "确认下架"}
        pendingLabel="处理中…"
        isPending={remove.isPending || restore.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={() => {
          if (!target) return;
          if (target.deleted) restore.mutate(target);
          else remove.mutate(target);
        }}
      />
    </div>
  );
}
