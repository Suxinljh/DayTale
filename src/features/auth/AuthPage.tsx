import {
  AlertCircleFreeIcons,
  ArrowRight01FreeIcons,
  Key01FreeIcons,
  LockPasswordFreeIcons,
  Mail01FreeIcons,
  ViewFreeIcons,
  ViewOffFreeIcons,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Checkbox, Spinner } from "@heroui/react";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, Link, useLocation, useNavigate } from "react-router";

import { AuthField } from "@/components/auth/AuthField";
import { AuthBrand, AuthLayout } from "@/components/auth/AuthLayout";
import { OtpInput } from "@/components/auth/OtpInput";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { playRise } from "@/lib/motion";

const RESEND_SECONDS = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Credential = "otp" | "password";
type Step = "email" | "code";

/** Maps server codes to user language without leaking which addresses exist. */
function messageFor(code?: string, fallback?: string): string {
  switch (code) {
    case "INVALID_OTP":
      return "验证码不对，检查一下再试。";
    case "OTP_EXPIRED":
      return "验证码已过期，请重新获取。";
    case "TOO_MANY_REQUESTS":
    case "RATE_LIMITED":
      return "操作太频繁了，请稍等一会儿再试。";
    case "INVALID_EMAIL_OR_PASSWORD":
      return "邮箱或密码不正确，也可以改用验证码登录。";
    case "INVALID_EMAIL":
      return "请输入正确的邮箱地址。";
    default:
      return fallback ?? "出了点问题，请再试一次。";
  }
}

export function AuthPage() {
  const { data: session } = authClient.useSession();
  const navigate = useNavigate();
  const location = useLocation();

  const [credential, setCredential] = useState<Credential>("otp");
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const formRef = useRef<HTMLFormElement>(null);
  const enteredRef = useRef(false);

  /**
   * Switching between password and code swaps most of the form; a short fade
   * makes that read as one form changing rather than fields teleporting. A
   * layout effect keeps the new fields from flashing before the fade starts,
   * and the first run is skipped — the page has its own staggered entrance.
   */
  useLayoutEffect(() => {
    if (!enteredRef.current) {
      enteredRef.current = true;
      return;
    }
    if (formRef.current) playRise(formRef.current, 140);
  }, [credential, step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (session) {
    return <Navigate to={from} replace />;
  }

  const emailValid = EMAIL_PATTERN.test(email.trim());
  const onCodeStep = credential === "otp" && step === "code";

  const switchCredential = (next: Credential) => {
    setCredential(next);
    setStep("email");
    setCode("");
    setPassword("");
    setShowPassword(false);
    setError(null);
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
      setError(messageFor(failure.code, failure.message));
      return;
    }
    setStep("code");
    setCode("");
    setCooldown(RESEND_SECONDS);
  };

  const verifyCode = async () => {
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.signIn.emailOtp({
      email: email.trim(),
      otp: code,
    });
    setBusy(false);

    if (failure) {
      setError(messageFor(failure.code, failure.message));
      return;
    }
    navigate(from, { replace: true });
  };

  const signInWithPassword = async () => {
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.signIn.email({
      email: email.trim(),
      password,
    });
    setBusy(false);

    if (failure) {
      setError(messageFor(failure.code, failure.message));
      return;
    }
    navigate(from, { replace: true });
  };

  /**
   * The primary action stays enabled and explains itself on click, the way the
   * reference does it — a disabled white button reads as a broken page. Native
   * `required`/`minLength` are silenced by `noValidate` so the message lands in
   * the same alert block as server errors.
   */
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    if (!emailValid) {
      setError("请输入正确的邮箱地址。");
      return;
    }
    if (!agreed) {
      setError("请先阅读并同意用户协议与隐私政策。");
      return;
    }

    if (credential === "password") {
      if (password.length < 8) {
        setError("密码至少 8 位。");
        return;
      }
      return void signInWithPassword();
    }

    if (step === "email") return void sendCode();
    if (code.length !== 6) {
      setError("请输入 6 位验证码。");
      return;
    }
    return void verifyCode();
  };

  /** Typing again should clear a stale complaint, not leave it hanging. */
  const clearError = () => {
    if (error) setError(null);
  };

  const heading =
    credential === "password"
      ? "欢迎回来。"
      : step === "code"
        ? "查收邮件。"
        : "登录或注册。";

  const subtitle =
    credential === "password"
      ? ""
      : step === "code"
        ? "我们已发送 6 位验证码到"
        : "只要一个邮箱就够了，不必设置密码。";

  const submitLabel = busy
    ? "请稍候…"
    : credential === "password"
      ? "登录"
      : step === "code"
        ? "验证并继续"
        : "发送验证码";

  return (
    <AuthLayout>
      <div className="auth-reveal">
        <div className="auth-reveal auth-reveal-1">
          <AuthBrand />
        </div>

        <h1 className="auth-reveal auth-reveal-2 mt-9 text-[27px] leading-tight font-medium tracking-tight text-neutral-0">
          {heading}
        </h1>
        {subtitle ? (
          <p className="auth-reveal auth-reveal-2 mt-2.5 text-[13px] leading-relaxed text-neutral-450">
            {subtitle}
          </p>
        ) : null}
        {onCodeStep ? (
          <p className="mt-1.5 text-[13px] break-all text-neutral-200">{email.trim()}</p>
        ) : null}

        <form
          ref={formRef}
          className="auth-reveal auth-reveal-3 mt-8 space-y-4"
          onSubmit={handleSubmit}
          noValidate
        >
          {onCodeStep ? (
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

              <div className="flex items-center justify-between text-[13px]">
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setCode("");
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
          ) : (
            <>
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
                enterKeyHint={credential === "password" ? "next" : "send"}
                placeholder="you@example.com"
              />

              {credential === "password" ? (
                <AuthField
                  label="密码"
                  icon={LockPasswordFreeIcons}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  minLength={8}
                  value={password}
                  onChange={(value) => {
                    setPassword(value);
                    clearError();
                  }}
                  autoComplete="current-password"
                  enterKeyHint="go"
                  placeholder="至少 8 位"
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-pressed={showPassword}
                      aria-label={showPassword ? "隐藏密码" : "显示密码"}
                      className="grid size-10 place-items-center rounded-full text-neutral-450 transition-colors hover:bg-neutral-0/5 hover:text-neutral-0"
                    >
                      <HugeiconsIcon
                        icon={showPassword ? ViewOffFreeIcons : ViewFreeIcons}
                        size={17}
                        strokeWidth={1.6}
                        aria-hidden
                      />
                    </button>
                  }
                />
              ) : null}

              {credential === "password" ? (
                <div className="-mt-1 text-right text-[13px]">
                  <Link
                    to="/forgot-password"
                    className="text-neutral-450 underline decoration-neutral-700 underline-offset-4 transition-colors hover:text-neutral-0"
                  >
                    忘记密码？
                  </Link>
                </div>
              ) : null}

              <Checkbox
                isSelected={agreed}
                onChange={(value) => {
                  setAgreed(value);
                  clearError();
                }}
                className="pt-1 text-[12px] leading-relaxed text-neutral-450"
              >
                <Checkbox.Content className="flex items-start gap-2.5 text-[12px] leading-relaxed text-neutral-450">
                  <Checkbox.Control className="mt-px shrink-0 rounded-[6px] border border-bone-a300 bg-neutral-0/5">
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  我已阅读并同意{" "}
                  <Link
                    to="/terms"
                    className="text-neutral-200 underline decoration-neutral-600 underline-offset-2 transition-colors hover:text-neutral-0"
                  >
                    用户协议
                  </Link>{" "}
                  与{" "}
                  <Link
                    to="/privacy"
                    className="text-neutral-200 underline decoration-neutral-600 underline-offset-2 transition-colors hover:text-neutral-0"
                  >
                    隐私政策
                  </Link>
                  。
                </Checkbox.Content>
              </Checkbox>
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

          {onCodeStep ? (
            <Button
              type="submit"
              variant="inverse"
              size="xl"
              className="w-full"
              disabled={busy}
            >
              {busy ? (
                <Spinner size="sm" color="current" aria-hidden />
              ) : (
                <HugeiconsIcon
                  icon={ArrowRight01FreeIcons}
                  size={17}
                  strokeWidth={1.8}
                  aria-hidden
                />
              )}
              {submitLabel}
            </Button>
          ) : (
            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              <Button
                variant="secondary"
                size="xl"
                onClick={() =>
                  switchCredential(credential === "password" ? "otp" : "password")
                }
                className="w-full gap-2 px-5 text-[14px]"
              >
                <HugeiconsIcon
                  icon={credential === "password" ? Mail01FreeIcons : Key01FreeIcons}
                  size={15}
                  strokeWidth={1.7}
                  aria-hidden
                />
                {credential === "password" ? "验证码登录" : "密码登录"}
              </Button>

              <Button
                type="submit"
                variant="inverse"
                size="xl"
                className="w-full gap-2 px-5 text-[15px]"
                disabled={busy}
              >
                {busy ? <Spinner size="sm" color="current" aria-hidden /> : null}
                {submitLabel}
              </Button>
            </div>
          )}
        </form>
      </div>
    </AuthLayout>
  );
}
