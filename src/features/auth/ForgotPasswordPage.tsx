import {
  AlertCircleFreeIcons,
  ArrowLeft01FreeIcons,
  ArrowRight01FreeIcons,
  CheckmarkCircle01FreeIcons,
  Loading03FreeIcons,
  LockPasswordFreeIcons,
  Mail01FreeIcons,
  Shield01FreeIcons,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";

import { AuthField } from "@/components/auth/AuthField";
import { AuthBrand, AuthLayout } from "@/components/auth/AuthLayout";
import { OtpInput } from "@/components/auth/OtpInput";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

const RESEND_SECONDS = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Step = "email" | "reset" | "done";

function messageFor(code?: string, fallback?: string): string {
  switch (code) {
    case "INVALID_OTP":
      return "验证码不对，检查一下再试。";
    case "OTP_EXPIRED":
      return "验证码已过期，请重新获取。";
    case "TOO_MANY_REQUESTS":
    case "RATE_LIMITED":
      return "操作太频繁了，请稍等一会儿再试。";
    case "INVALID_EMAIL":
      return "请输入正确的邮箱地址。";
    case "PASSWORD_TOO_SHORT":
      return "密码至少 8 位。";
    default:
      return fallback ?? "出了点问题，请再试一次。";
  }
}

/**
 * Sign PRD §3.2: reset is an OTP flow, not a magic link. The send endpoint
 * answers identically for unknown addresses, so this page never reveals
 * whether an account exists.
 */
export function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const emailValid = EMAIL_PATTERN.test(email.trim());

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.emailOtp.requestPasswordReset({
      email: email.trim(),
    });
    setBusy(false);

    if (failure) {
      setError(messageFor(failure.code, failure.message));
      return;
    }
    setStep("reset");
    setCode("");
    setCooldown(RESEND_SECONDS);
  };

  const resetPassword = async () => {
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.emailOtp.resetPassword({
      email: email.trim(),
      otp: code,
      password,
    });
    setBusy(false);

    if (failure) {
      setError(messageFor(failure.code, failure.message));
      return;
    }
    setStep("done");
  };

  /** Same rule as the sign-in form: always enabled, complain on click. */
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    if (!emailValid) {
      setError("请输入正确的邮箱地址。");
      return;
    }
    if (step === "email") return void sendCode();

    if (step === "reset") {
      if (code.length !== 6) {
        setError("请输入 6 位验证码。");
        return;
      }
      if (password.length < 8) {
        setError("密码至少 8 位。");
        return;
      }
      if (confirm !== password) {
        setError("两次输入的密码不一致。");
        return;
      }
      return void resetPassword();
    }
  };

  const clearError = () => {
    if (error) setError(null);
  };

  const heading =
    step === "done" ? "密码已更新。" : step === "reset" ? "查收邮件。" : "重设密码。";

  const subtitle =
    step === "done"
      ? "现在可以用新密码重新登录了。"
      : step === "reset"
        ? "填入收到的 6 位验证码，并设置一个新密码。"
        : "我们会发送一个 6 位验证码到你的邮箱。";

  return (
    <AuthLayout>
      <div className="auth-reveal">
        <div className="auth-reveal auth-reveal-1">
          <AuthBrand />
        </div>

        <h1 className="auth-reveal auth-reveal-2 mt-9 text-[27px] leading-tight font-medium tracking-tight text-neutral-0">
          {heading}
        </h1>
        <p className="auth-reveal auth-reveal-2 mt-2.5 text-[13px] leading-relaxed text-neutral-450">
          {subtitle}
        </p>
        {step === "reset" ? (
          <p className="mt-1.5 text-[13px] break-all text-neutral-200">{email.trim()}</p>
        ) : null}

        {step === "done" ? (
          <div className="mt-8">
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-bone-a200 bg-neutral-0/[0.04] px-5 py-6 text-center">
              <HugeiconsIcon
                icon={CheckmarkCircle01FreeIcons}
                size={28}
                strokeWidth={1.4}
                aria-hidden
                className="text-neutral-0"
              />
              <p className="text-[13px] leading-relaxed text-neutral-450">
                重新登录后，之前其他设备上的登录状态会失效。
              </p>
            </div>

            <Link
              to="/login"
              className="mt-5 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-neutral-0 px-7 text-[15px] font-medium text-neutral-1000 transition-colors hover:bg-neutral-200"
            >
              <HugeiconsIcon
                icon={ArrowLeft01FreeIcons}
                size={16}
                strokeWidth={1.8}
                aria-hidden
              />
              返回登录
            </Link>
          </div>
        ) : (
          <>
            <form
              className="auth-reveal auth-reveal-3 mt-8 space-y-4"
              onSubmit={handleSubmit}
              noValidate
            >
              {step === "email" ? (
                <AuthField
                  label="邮箱"
                  icon={Mail01FreeIcons}
                  name="email"
                  type="email"
                  value={email}
                  onChange={(value) => {
                    setEmail(value);
                    clearError();
                  }}
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck="false"
                  enterKeyHint="send"
                  placeholder="you@example.com"
                />
              ) : (
                <>
                  <OtpInput
                    value={code}
                    onChange={(value) => {
                      setCode(value);
                      clearError();
                    }}
                    disabled={busy}
                    invalid={Boolean(error)}
                    autoFocus
                  />

                  <AuthField
                    label="新密码"
                    icon={LockPasswordFreeIcons}
                    name="password"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(value) => {
                      setPassword(value);
                      clearError();
                    }}
                    autoComplete="new-password"
                    enterKeyHint="next"
                    placeholder="至少 8 位"
                  />

                  <AuthField
                    label="确认密码"
                    icon={LockPasswordFreeIcons}
                    name="confirm"
                    type="password"
                    minLength={8}
                    value={confirm}
                    onChange={(value) => {
                      setConfirm(value);
                      clearError();
                    }}
                    autoComplete="new-password"
                    enterKeyHint="go"
                    placeholder="再输入一次"
                  />

                  <div className="flex items-center justify-between text-[13px]">
                    <button
                      type="button"
                      onClick={() => {
                        setStep("email");
                        setCode("");
                        setPassword("");
                        setConfirm("");
                        setError(null);
                      }}
                      className="text-neutral-450 underline decoration-neutral-700 underline-offset-4 transition-colors hover:text-neutral-0"
                    >
                      更换邮箱
                    </button>

                    <button
                      type="button"
                      disabled={cooldown > 0 || busy}
                      onClick={() => void sendCode()}
                      className="text-neutral-200 underline decoration-neutral-600 underline-offset-4 transition-colors hover:text-neutral-0 disabled:text-neutral-600 disabled:no-underline"
                    >
                      {cooldown > 0 ? `${cooldown} 秒后可重发` : "重新发送"}
                    </button>
                  </div>
                </>
              )}

              {error ? (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-red-400/25 bg-red-500/[0.08] px-3.5 py-2.5 text-[13px] leading-relaxed text-red-200"
                >
                  <HugeiconsIcon
                    icon={AlertCircleFreeIcons}
                    size={15}
                    strokeWidth={1.7}
                    aria-hidden
                    className="mt-0.5 shrink-0 text-red-300"
                  />
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="inverse"
                size="xl"
                className="w-full gap-2 text-[15px]"
                disabled={busy}
              >
                {busy ? (
                  <HugeiconsIcon
                    icon={Loading03FreeIcons}
                    size={16}
                    strokeWidth={1.8}
                    aria-hidden
                    className="animate-spin"
                  />
                ) : (
                  <HugeiconsIcon
                    icon={ArrowRight01FreeIcons}
                    size={16}
                    strokeWidth={1.8}
                    aria-hidden
                  />
                )}
                {busy ? "请稍候…" : step === "email" ? "发送验证码" : "设置新密码"}
              </Button>
            </form>

            <p className="mt-6 text-[13px] text-neutral-450">
              想起来了？{" "}
              <Link
                to="/login"
                className="text-neutral-0 underline decoration-neutral-600 underline-offset-4 transition-colors hover:decoration-neutral-200"
              >
                返回登录
              </Link>
            </p>
          </>
        )}

        <div className="auth-reveal auth-reveal-4 mt-7 flex items-center gap-2 text-[11px] text-neutral-450">
          <HugeiconsIcon
            icon={Shield01FreeIcons}
            size={13}
            strokeWidth={1.7}
            aria-hidden
          />
          验证码 10 分钟内有效，用后即失效
        </div>
      </div>
    </AuthLayout>
  );
}
