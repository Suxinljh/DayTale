import { useQuery } from "@tanstack/react-query";

import { formatBytes } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { api } from "@/services/api-client";

const chipClass =
  "inline-flex h-9 shrink-0 items-center rounded-full bg-neutral-0/[0.06] px-4 text-[13px] text-neutral-0 transition-colors hover:bg-neutral-0/[0.12]";

/**
 * The Android side-load entry (Technical-Spec §11 publish flow).
 *
 * It reads `/app/latest` — the very manifest the app's own updater polls — so
 * the link here is always whatever build is currently published, never a copy
 * that has to be edited after every release. Nothing is cached across a whole
 * session: `staleTime` zero means the row is re-read each time the panel opens,
 * which is exactly the moment a person is about to download.
 */
export function AndroidDownloadCard() {
  const releaseQuery = useQuery({
    queryKey: queryKeys.appRelease,
    queryFn: ({ signal }) => api.releases.latest({ signal }),
    staleTime: 0,
  });

  const release = releaseQuery.data ?? null;
  const failed = releaseQuery.isError;

  const subtitle = releaseQuery.isPending
    ? "读取中…"
    : failed
      ? "暂时读不到版本信息，稍后再试。"
      : !release
        ? "还没有发布过安装包。"
        : `最新版本 ${release.versionName} · ${formatBytes(release.size)}`;

  return (
    <div className="overflow-hidden rounded-[20px] border border-line bg-neutral-0/[0.03]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-5">
        <div className="min-w-0">
          <p className="text-[15px] text-neutral-0">安卓应用下载</p>
          <p className="mt-1 text-[12px] leading-relaxed text-neutral-450">{subtitle}</p>
          {release?.notes ? (
            <p className="mt-1.5 text-[12px] leading-relaxed whitespace-pre-line text-neutral-450">
              {release.notes}
            </p>
          ) : null}
        </div>
        {/* A plain anchor: the response already carries
            `Content-Disposition: attachment`, so the browser saves the APK
            instead of trying to render it in a tab. */}
        {release ? (
          <a href={release.url} download={release.fileName} className={chipClass}>
            下载 APK
          </a>
        ) : (
          <span
            aria-disabled="true"
            className={`${chipClass} pointer-events-none opacity-45`}
          >
            下载 APK
          </span>
        )}
      </div>
      <p className="px-6 pb-5 text-[11px] leading-relaxed text-neutral-450">
        安装前需要在系统里允许「安装未知来源应用」。已装过旧版本时直接覆盖安装即可，
        签名一致，照片与相册不受影响。
      </p>
    </div>
  );
}
