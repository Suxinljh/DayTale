import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { formatBytes } from "@/lib/format";

import { adminApi } from "../api";
import {
  actionClass,
  dangerActionClass,
  inputClass,
  Panel,
  Pill,
  Table,
  Td,
} from "../components/ui";

function formatDate(ms: number): string {
  return new Date(ms).toLocaleString("zh-CN", { hour12: false });
}

export function UserDetailPage() {
  const { userId = "" } = useParams();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [days, setDays] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showBan, setShowBan] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const detail = useQuery({
    queryKey: ["admin", "user", userId],
    queryFn: ({ signal }) => adminApi.user(userId, signal),
    enabled: Boolean(userId),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "user", userId] });
    queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
  };

  const failure = (error: unknown) =>
    notify(error instanceof Error ? error.message : "操作失败");

  const ban = useMutation({
    mutationFn: () =>
      adminApi.ban(userId, {
        reason: reason.trim() || undefined,
        expiresInDays: days ? Number(days) : undefined,
      }),
    onSuccess: () => {
      notify("已停用该账号，会话已全部失效。");
      setShowBan(false);
      setReason("");
      setDays("");
      refresh();
    },
    onError: failure,
  });

  const unban = useMutation({
    mutationFn: () => adminApi.unban(userId),
    onSuccess: () => {
      notify("已恢复该账号。");
      refresh();
    },
    onError: failure,
  });

  const revoke = useMutation({
    mutationFn: () => adminApi.revokeSessions(userId),
    onSuccess: () => {
      notify("已撤销全部会话。");
      refresh();
    },
    onError: failure,
  });

  const reset = useMutation({
    mutationFn: () => adminApi.resetPassword(userId, newPassword),
    onSuccess: () => {
      notify("密码已重置，旧会话已失效。");
      setNewPassword("");
      setShowPassword(false);
      refresh();
    },
    onError: failure,
  });

  if (detail.isPending) return <PageSkeleton />;
  if (detail.error) {
    return <ErrorState message={detail.error.message} onRetry={() => detail.refetch()} />;
  }

  const user = detail.data;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/users" className="text-[12px] text-muted hover:text-ink">
            ← 用户列表
          </Link>
          <h1 className="mt-2 font-display text-[24px] leading-none">{user.email}</h1>
          <p className="mt-2 text-[12px] text-muted">
            {user.name} · 注册于 {formatDate(user.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {user.banned ? <Pill tone="danger">已停用</Pill> : <Pill tone="ok">正常</Pill>}
          {user.role === "admin" ? <Pill>管理员</Pill> : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: "相册", value: user.albumCount },
          { label: "瞬间", value: user.momentCount },
          { label: "照片", value: user.photoCount },
        ].map((item) => (
          <div key={item.label} className="rounded-[14px] border border-line px-4 py-3">
            <p className="text-[12px] text-muted">{item.label}</p>
            <p className="mt-1 font-display text-[20px]">{item.value}</p>
          </div>
        ))}
        <div className="rounded-[14px] border border-line px-4 py-3">
          <p className="text-[12px] text-muted">存储用量</p>
          <p className="mt-1 font-display text-[20px]">{formatBytes(user.bytesUsed)}</p>
        </div>
      </div>

      <Panel title="账号操作">
        <div className="flex flex-wrap items-center gap-3 px-5 py-4 text-[12px]">
          {user.banned ? (
            <button
              type="button"
              className={actionClass}
              disabled={unban.isPending}
              onClick={() => unban.mutate()}
            >
              解封账号
            </button>
          ) : (
            <button
              type="button"
              className={dangerActionClass}
              onClick={() => setShowBan((value) => !value)}
            >
              停用账号
            </button>
          )}
          <button
            type="button"
            className={actionClass}
            disabled={revoke.isPending}
            onClick={() => revoke.mutate()}
          >
            撤销全部会话
          </button>
          <button
            type="button"
            className={actionClass}
            onClick={() => setShowPassword((value) => !value)}
          >
            重置密码
          </button>
        </div>

        {user.banned && user.banReason ? (
          <p className="border-t border-line px-5 py-3 text-[12px] text-muted">
            停用原因：{user.banReason}
            {user.banExpires ? ` · 到期 ${formatDate(user.banExpires)}` : ""}
          </p>
        ) : null}

        {showBan ? (
          <div className="flex flex-wrap items-end gap-2 border-t border-line px-5 py-4">
            <input
              className={`${inputClass} min-w-[220px] flex-1`}
              placeholder="停用原因（可选）"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <input
              className={`${inputClass} w-[140px]`}
              placeholder="天数（空=永久）"
              inputMode="numeric"
              value={days}
              onChange={(event) => setDays(event.target.value)}
            />
            <Button
              size="sm"
              variant="danger"
              disabled={ban.isPending}
              onClick={() => ban.mutate()}
            >
              {ban.isPending ? "处理中…" : "确认停用"}
            </Button>
          </div>
        ) : null}

        {showPassword ? (
          <div className="flex flex-wrap items-end gap-2 border-t border-line px-5 py-4">
            <input
              className={`${inputClass} min-w-[220px] flex-1`}
              type="text"
              placeholder="临时密码（至少 8 位）"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
            <Button
              size="sm"
              disabled={reset.isPending || newPassword.length < 8}
              onClick={() => reset.mutate()}
            >
              {reset.isPending ? "处理中…" : "确认重置"}
            </Button>
          </div>
        ) : null}
      </Panel>

      <Panel title={`活跃会话（${user.sessions.length}）`}>
        <Table
          head={["会话 ID", "创建时间", "到期时间", "IP", "客户端"]}
          empty={user.sessions.length === 0}
        >
          {user.sessions.map((item) => (
            <tr key={item.id}>
              <Td className="font-mono text-[11px]">…{item.id.slice(-8)}</Td>
              <Td>{formatDate(item.createdAt)}</Td>
              <Td>{formatDate(item.expiresAt)}</Td>
              <Td>{item.ipAddress ?? "—"}</Td>
              <Td className="max-w-[260px] truncate text-[11px]">
                {item.userAgent ?? "—"}
              </Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
