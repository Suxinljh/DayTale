import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import { Checkbox, Spinner } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";

import { api, ApiClientError } from "@/services/api-client";

const chipClass =
  "h-9 shrink-0 rounded-full border border-line bg-neutral-0/[0.06] px-4 text-[13px] text-neutral-0 transition-colors hover:border-neutral-600 hover:bg-neutral-0/[0.1]";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

function Field({ label, ...props }: FieldProps) {
  return (
    <label className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <span className="text-[13px] text-neutral-450">{label}</span>
      <input
        {...props}
        className="field-surface h-11 w-full rounded-full px-4 text-[14px] text-neutral-0 outline-none sm:w-[260px]"
      />
    </label>
  );
}

/**
 * Sign PRD §5.5. OTP-registered accounts start without a credential row, so the
 * first password uses a different endpoint from a later change.
 *
 * The card stays collapsed to one summary row (reference screenshot 3) — the
 * form only appears once the user asks to set or change the password.
 */
export function PasswordSection() {
  const queryClient = useQueryClient();
  const securityQuery = useQuery({
    queryKey: ["settings", "security"],
    queryFn: api.settings.security,
  });

  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [revokeOthers, setRevokeOthers] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const passwordSet = securityQuery.data?.passwordSet ?? false;
  const mismatch = confirm.length > 0 && confirm !== next;

  const mutation = useMutation({
    mutationFn: async () => {
      if (passwordSet) {
        return api.settings.changePassword({
          currentPassword: current,
          newPassword: next,
          revokeOtherSessions: revokeOthers,
        });
      }
      return api.settings.setPassword({ newPassword: next });
    },
    onSuccess: async () => {
      setCurrent("");
      setNext("");
      setConfirm("");
      setRevokeOthers(false);
      setDone(passwordSet ? "密码已修改。" : "密码已设置。");
      await queryClient.invalidateQueries({ queryKey: ["settings", "security"] });
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDone(null);
    mutation.mutate();
  };

  const error = mutation.error;
  const errorMessage =
    error instanceof ApiClientError
      ? error.message
      : error
        ? "出了点问题，请再试一次。"
        : null;

  const disabled =
    mutation.isPending ||
    next.length < 8 ||
    confirm !== next ||
    (passwordSet && current.length === 0);

  return (
    <div className="overflow-hidden rounded-[20px] border border-line bg-neutral-0/[0.03]">
      <div className="flex items-center justify-between gap-6 px-6 py-5">
        <div className="min-w-0">
          <p className="text-[15px] text-neutral-0">密码</p>
          <p className="mt-1 text-[12px] leading-relaxed text-neutral-450">
            {securityQuery.isPending
              ? "读取中…"
              : passwordSet
                ? "已设置 · 密码和邮箱验证码都能登录"
                : "未设置 · 目前只能用邮箱验证码登录"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((value) => !value);
            setDone(null);
          }}
          aria-expanded={open}
          className={chipClass}
        >
          {open ? "收起" : passwordSet ? "修改密码" : "设置密码"}
        </button>
      </div>

      {open ? (
        <form className="border-t border-line" onSubmit={handleSubmit}>
          <div className="divide-y divide-line border-b border-line">
            {passwordSet ? (
              <div className="px-6 py-4">
                <Field
                  label="当前密码"
                  name="current-password"
                  type="password"
                  required
                  value={current}
                  onChange={(event) => setCurrent(event.target.value)}
                  autoComplete="current-password"
                />
              </div>
            ) : null}

            <div className="px-6 py-4">
              <Field
                label={passwordSet ? "新密码" : "密码"}
                name="new-password"
                type="password"
                required
                minLength={8}
                value={next}
                onChange={(event) => setNext(event.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div className="px-6 py-4">
              <Field
                label="确认密码"
                name="confirm-password"
                type="password"
                required
                minLength={8}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>

          <div className="space-y-4 px-6 pt-5 pb-5">
            {passwordSet ? (
              <Checkbox
                isSelected={revokeOthers}
                onChange={setRevokeOthers}
                className="text-[12px] leading-relaxed text-neutral-450"
              >
                <Checkbox.Content className="flex items-start gap-2.5 text-[12px] text-neutral-450">
                  <Checkbox.Control className="mt-0.5 shrink-0 rounded-[5px] border border-bone-a300 bg-neutral-0/5">
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  修改密码后，让其他设备退出登录。
                </Checkbox.Content>
              </Checkbox>
            ) : null}

            {mismatch ? (
              <p role="alert" className="text-[12px] text-red-300">
                两次输入的密码不一致。
              </p>
            ) : null}

            {errorMessage ? (
              <p role="alert" className="text-[12px] text-red-300">
                {errorMessage}
              </p>
            ) : null}

            {done ? <p className="text-[12px] text-neutral-0">{done}</p> : null}

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="submit"
                disabled={disabled}
                className="border border-bone-a200 bg-neutral-800 transition-colors hover:border-neutral-450 hover:bg-neutral-700 inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] text-neutral-0 disabled:opacity-45"
              >
                {mutation.isPending ? (
                  <>
                    <Spinner size="sm" color="current" aria-hidden />
                    请稍候…
                  </>
                ) : passwordSet ? (
                  "确认修改"
                ) : (
                  "确认设置"
                )}
              </button>
              <p className="text-[11px] text-neutral-450">至少 8 位。</p>
            </div>

            <p className="text-[11px] text-neutral-450">
              想不起当前密码？{" "}
              <Link
                to="/forgot-password"
                className="text-neutral-0 underline decoration-neutral-600 underline-offset-4"
              >
                用邮箱验证码重设
              </Link>
            </p>
          </div>
        </form>
      ) : null}
    </div>
  );
}
