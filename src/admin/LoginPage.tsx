import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

import { inputClass } from "./components/ui";

/**
 * Console sign-in (Admin Console PRD §6.5). Same Better Auth instance, but this
 * host keeps its own host-only cookie: signing in here never touches the app's
 * session, and vice versa.
 */
export function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = () => navigate("/", { replace: true });

  const signInWithPassword = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.signIn.email({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (failure) {
      setError(
        failure.code === "BANNED_USER" ? "该账号已被停用。" : "邮箱或密码不正确。",
      );
      return;
    }
    finish();
  };

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: "sign-in",
    });
    setBusy(false);
    if (failure) {
      setError(failure.message ?? "验证码发送失败。");
      return;
    }
    setSent(true);
  };

  const verifyCode = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.signIn.emailOtp({
      email: email.trim(),
      otp: code.trim(),
    });
    setBusy(false);
    if (failure) {
      setError("验证码不对或已过期。");
      return;
    }
    finish();
  };

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-[380px]">
        <p className="font-display text-[24px] leading-none">DayTale</p>
        <p className="mt-2 text-[11px] uppercase tracking-[0.18em] text-muted">
          Admin Console
        </p>

        <div className="mt-8 rounded-[20px] border border-line bg-neutral-0/[0.03] p-6">
          <div className="mb-5 flex gap-1 text-[12px]">
            {(["password", "otp"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setMode(item);
                  setError(null);
                }}
                className={
                  mode === item
                    ? "rounded-full bg-neutral-0/[0.1] px-3 py-1.5 text-ink"
                    : "rounded-full px-3 py-1.5 text-muted"
                }
              >
                {item === "password" ? "密码登录" : "验证码登录"}
              </button>
            ))}
          </div>

          <form
            onSubmit={
              mode === "password" ? signInWithPassword : sent ? verifyCode : undefined
            }
            className="flex flex-col gap-3"
          >
            <input
              className={inputClass}
              type="email"
              required
              placeholder="管理员邮箱"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />

            {mode === "password" ? (
              <input
                className={inputClass}
                type="password"
                required
                placeholder="密码"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            ) : sent ? (
              <input
                className={inputClass}
                inputMode="numeric"
                required
                placeholder="6 位验证码"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            ) : null}

            {error ? <p className="text-[12px] text-red-400">{error}</p> : null}

            {mode === "otp" && !sent ? (
              <Button disabled={busy} onClick={sendCode}>
                {busy ? "发送中…" : "发送验证码"}
              </Button>
            ) : (
              <Button type="submit" disabled={busy}>
                {busy ? "登录中…" : "登录"}
              </Button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
