import { useState, type CSSProperties } from "react";
import { ListBox, Select } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";

import { ErrorState } from "@/components/ui/error-state";
import { SignOutDialog } from "@/components/ui/sign-out-dialog";
import { PageSkeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { formatBytes, countLabel } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { api } from "@/services/api-client";
import { APP_VERSION } from "@shared/version";
import { imageCache } from "@/features/image-cache/core/cache-manager";
import {
  clearImageCache,
  readCacheStats,
  requestPersistence,
} from "@/features/image-cache/stats/cache-stats";

import { PasswordSection } from "./PasswordSection";

/** Cards are label-left / value-right rows split by inset hairlines. */
const cardClass = "overflow-hidden rounded-[20px] border border-line bg-neutral-0/[0.03]";
const rowClass =
  "flex min-h-[64px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-4";
const labelClass = "text-[14px] text-neutral-0";
const valueClass = "text-[14px] text-neutral-450";
/** Borderless chip: the fill alone marks the control. */
const chipClass =
  "h-9 shrink-0 rounded-full bg-neutral-0/[0.06] px-4 text-[13px] text-neutral-0 transition-colors hover:bg-neutral-0/[0.12]";

const SECTIONS = [
  { id: "profile", label: "个人资料" },
  { id: "preferences", label: "偏好" },
  { id: "storage", label: "存储" },
  { id: "image-cache", label: "图片缓存" },
  { id: "security", label: "登录与安全" },
  { id: "account", label: "账号" },
] as const;

export function SettingsPage() {
  const { data: session } = authClient.useSession();
  const queryClient = useQueryClient();
  const [active, setActive] = useState<string>("profile");
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    // The local photo cache is account-scoped: drop it while the session that
    // authorised the bytes still exists. Cleanup never blocks the sign-out.
    if (session?.user?.id) {
      await imageCache.purgeAccount(session.user.id).catch(() => undefined);
    }
    await authClient.signOut();
    window.location.assign("/login");
  };

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: ({ signal }) => api.settings.get({ signal }),
  });
  const albumsQuery = useQuery({
    queryKey: queryKeys.albumAll,
    // The featured-album picker lists every album (cap: 50), not one page.
    queryFn: ({ signal }) =>
      api.albums.list({ limit: 100, signal }).then((page) => page.items),
  });

  const updateFeatured = useMutation({
    mutationFn: (featuredAlbumId: string | null) =>
      api.settings.update({ featuredAlbumId }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albums }),
      ]);
    },
  });

  const accountId = session?.user?.id ?? null;
  const cacheStatsQuery = useQuery({
    queryKey: queryKeys.imageCacheStats(accountId),
    queryFn: () => readCacheStats(accountId),
    enabled: Boolean(accountId),
  });

  const clearCache = useMutation({
    mutationFn: () => clearImageCache(accountId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.imageCacheStats(accountId),
      });
    },
  });

  const persistStorage = useMutation({
    mutationFn: requestPersistence,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.imageCacheStats(accountId),
      });
    },
  });

  if (settingsQuery.isPending) return <PageSkeleton />;

  if (settingsQuery.error || !settingsQuery.data) {
    return (
      <ErrorState
        title="设置暂时打不开。"
        message={settingsQuery.error?.message}
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  const settings = settingsQuery.data;
  const albums = albumsQuery.data ?? [];

  const jumpTo = (id: string) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="motion-fade">
      <header>
        <h1 className="text-[30px] leading-tight font-medium tracking-tight sm:text-[34px]">
          个人设置
        </h1>
        <p className="mt-2 text-[13px] text-neutral-450">账号、偏好与存储都在这里。</p>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start">
        {/* Liquid glass panel. The wrapper carries the responsive display/hidden
            utilities because `.liquid-glass` sets `display` unlayered and would
            otherwise beat `hidden`. Item states are white-alpha washes rather
            than solid neutral steps — over a translucent plate a solid dark
            fill reads darker than the panel it sits on. */}
        <div className="hidden lg:sticky lg:top-24 lg:block">
          <nav
            aria-label="设置分节"
            className="liquid-glass liquid-glass-panel p-2"
            style={{ "--lg-radius": "22px", gap: "2px" } as CSSProperties}
          >
            {SECTIONS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => jumpTo(id)}
                aria-current={active === id ? "true" : undefined}
                className={cn(
                  "flex h-10 w-full items-center rounded-[12px] px-3.5 text-left text-[14px] transition-colors",
                  active === id
                    ? "bg-neutral-0/[0.14] text-neutral-0"
                    : "text-neutral-450 hover:bg-neutral-0/[0.06] hover:text-neutral-0",
                )}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-5">
          <section id="profile" className="scroll-mt-24">
            <h2 className="sr-only">个人资料</h2>
            <div className={`${cardClass} rule-inset`}>
              <div className={rowClass}>
                <span className={labelClass}>昵称</span>
                <span className={valueClass}>{session?.user.name}</span>
              </div>
              <div className={rowClass}>
                <span className={labelClass}>邮箱</span>
                <span className={`${valueClass} truncate`}>{session?.user.email}</span>
              </div>
            </div>
          </section>

          <section id="preferences" className="scroll-mt-24">
            <h2 className="sr-only">偏好</h2>
            <div className={cardClass}>
              <div className={rowClass}>
                <span id="featured-album-label" className={labelClass}>
                  精选相册
                </span>
                <Select
                  aria-labelledby="featured-album-label"
                  className="w-full sm:w-[240px]"
                  value={settings.featuredAlbumId ?? "auto"}
                  onChange={(key) =>
                    updateFeatured.mutate(key === "auto" ? null : String(key))
                  }
                  isDisabled={updateFeatured.isPending || albums.length === 0}
                >
                  <Select.Trigger className="field-flat flex h-11 w-full items-center rounded-full pr-3 pl-4 text-[13px] text-neutral-0">
                    <Select.Value />
                    <Select.Indicator className="text-neutral-450" />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      <ListBox.Item id="auto" textValue="最新">
                        最新
                      </ListBox.Item>
                      {albums.map((album) => (
                        <ListBox.Item
                          key={album.id}
                          id={album.id}
                          textValue={album.title}
                        >
                          {album.title}
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>
            </div>
          </section>

          <section id="storage" className="scroll-mt-24">
            <h2 className="sr-only">存储</h2>
            <div className={`${cardClass} rule-inset`}>
              <div className={rowClass}>
                <span className={labelClass}>照片</span>
                <span className={valueClass}>
                  {countLabel(settings.storage.photoCount, "张")}
                </span>
              </div>
              <div className={rowClass}>
                <span className={labelClass}>已用空间</span>
                <span className={valueClass}>
                  {formatBytes(settings.storage.bytesUsed)} /{" "}
                  {formatBytes(settings.storage.bytesLimit)}
                </span>
              </div>
              {settings.storage.pendingPhotoCount > 0 ? (
                <div className={rowClass}>
                  <span className={labelClass}>上传中</span>
                  <span className={valueClass}>
                    {countLabel(settings.storage.pendingPhotoCount, "张")} ·{" "}
                    {formatBytes(settings.storage.pendingBytes)}
                  </span>
                </div>
              ) : null}
              <div className={rowClass}>
                <span className={labelClass}>相册</span>
                <span className={valueClass}>{albums.length}</span>
              </div>
              <div className={rowClass}>
                <div>
                  <p className={labelClass}>回收站</p>
                  <p className="mt-1 text-[12px] text-neutral-450">
                    删除的内容保留 7 天，可恢复；不占用上方存储额度。
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={valueClass}>
                    {countLabel(settings.storage.trashItemCount, "项")} ·{" "}
                    {formatBytes(settings.storage.trashBytes)}
                  </span>
                  <Link
                    to="/settings/trash"
                    className={`${chipClass} inline-flex items-center`}
                  >
                    管理
                  </Link>
                </div>
              </div>
            </div>
          </section>

          <section id="image-cache" className="scroll-mt-24">
            <h2 className="sr-only">图片缓存</h2>
            <div className={`${cardClass} rule-inset`}>
              <div className={rowClass}>
                <div>
                  <p className={labelClass}>本机图片缓存</p>
                  <p className="mt-1 text-[12px] text-neutral-450">
                    已看过的照片会存在这台设备上，再次浏览时不再重新下载。
                  </p>
                </div>
                <span className={valueClass}>
                  {cacheStatsQuery.data
                    ? formatBytes(cacheStatsQuery.data.totalBytes)
                    : "—"}
                </span>
              </div>
              <div className={rowClass}>
                <span className={labelClass}>缩略图 · 原图</span>
                <span className={valueClass}>
                  {cacheStatsQuery.data
                    ? `${formatBytes(cacheStatsQuery.data.byVariant.thumbnail)} · ${formatBytes(
                        cacheStatsQuery.data.byVariant.original,
                      )}`
                    : "—"}
                </span>
              </div>
              <div className={rowClass}>
                <span className={labelClass}>设备可用配额</span>
                <span className={valueClass}>
                  {cacheStatsQuery.data?.quota
                    ? `${formatBytes(cacheStatsQuery.data.usage ?? 0)} / ${formatBytes(
                        cacheStatsQuery.data.quota,
                      )}`
                    : "浏览器未提供"}
                </span>
              </div>
              <div className={rowClass}>
                <div>
                  <p className={labelClass}>持久存储</p>
                  <p className="mt-1 text-[12px] text-neutral-450">
                    {cacheStatsQuery.data?.persisted
                      ? "已允许，浏览器不会自动清理。"
                      : "未允许，空间不足时系统可能回收缓存。"}
                  </p>
                </div>
                <button
                  type="button"
                  className={chipClass}
                  disabled={
                    persistStorage.isPending || cacheStatsQuery.data?.persisted === true
                  }
                  onClick={() => persistStorage.mutate()}
                >
                  {persistStorage.isPending ? "申请中…" : "申请持久存储"}
                </button>
              </div>
              <div className={rowClass}>
                <div>
                  <p className={labelClass}>清理图片缓存</p>
                  <p className="mt-1 text-[12px] text-neutral-450">
                    只删除这台设备上的副本，云端照片和相册不受影响。
                  </p>
                </div>
                <button
                  type="button"
                  className={chipClass}
                  disabled={clearCache.isPending}
                  onClick={() => clearCache.mutate()}
                >
                  {clearCache.isPending ? "清理中…" : "清理"}
                </button>
              </div>
            </div>
          </section>

          <section id="security" className="scroll-mt-24">
            <h2 className="sr-only">登录与安全</h2>
            <PasswordSection />
          </section>

          <section id="account" className="scroll-mt-24">
            <h2 className="sr-only">账号</h2>
            <div className={`${cardClass} rule-inset`}>
              <div className={rowClass}>
                <span className={labelClass}>版本</span>
                <span className={valueClass}>{APP_VERSION}</span>
              </div>
              <div className={rowClass}>
                <div>
                  <p className={labelClass}>退出登录</p>
                  <p className="mt-1 text-[12px] text-neutral-450">
                    退出后需要重新用邮箱验证码或密码登录。
                  </p>
                </div>
                <button
                  type="button"
                  className={chipClass}
                  onClick={() => setSignOutOpen(true)}
                >
                  退出登录
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <SignOutDialog
        isOpen={signOutOpen}
        isPending={signingOut}
        onCancel={() => setSignOutOpen(false)}
        onConfirm={() => void handleSignOut()}
      />
    </div>
  );
}
