import type { Env } from "@worker/types";

/**
 * OTP delivery through Cloudflare Email Service (`send_email` binding).
 *
 * The binding is absent in some local setups, so we fall back to logging the
 * code instead of failing the flow. The fallback never runs in production:
 * `EMAIL_FROM` and the binding are both declared in wrangler.jsonc.
 */

const OTP_TTL_MINUTES = 10;

export type OtpPurpose = "sign-in" | "forget-password";

function isLocalDeployment(env: Env): boolean {
  const host = new URL(env.APP_BASE_URL).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0";
}

/**
 * True when this deployment can actually deliver mail. Logging the code instead
 * is a local-development affordance only: in production it would write a usable
 * one-time code into the log stream while telling the user "sent".
 */
export function emailTransportReady(env: Env): boolean {
  if (env.EMAIL && env.EMAIL_TRANSPORT !== "log") return true;
  return isLocalDeployment(env);
}

export function otpEmailContent(otp: string, purpose: OtpPurpose = "sign-in") {
  const reset = purpose === "forget-password";
  const subject = reset ? "DayTale 重置密码验证码" : "DayTale 登录验证码";
  const action = reset
    ? "你正在重置 DayTale 的登录密码。"
    : "你正在使用邮箱登录或注册 DayTale。";

  const text = [
    "你好，",
    "",
    action,
    "",
    `你的验证码是：${otp}`,
    "",
    `验证码 ${OTP_TTL_MINUTES} 分钟内有效，请勿将验证码分享给其他人。`,
    "如果这不是你本人的操作，可以忽略此邮件。",
    "",
    "DayTale",
  ].join("\n");

  // Table-based layout and inline styles only: email clients strip <style> blocks.
  const html = `<!doctype html>
<html lang="zh-CN">
  <body style="margin:0;padding:24px;background:#f6f3ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#191816;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#fbf9f5;border:1px solid #e3ddd2;border-radius:12px;">
      <tr>
        <td style="padding:32px;">
          <p style="margin:0 0 24px;font-size:18px;font-weight:600;">DayTale</p>
          <p style="margin:0 0 12px;font-size:14px;line-height:22px;">你好，</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:22px;">${action}</p>
          <p style="margin:0 0 8px;font-size:13px;color:#6f6a61;">你的验证码是：</p>
          <p style="margin:0 0 20px;font-size:32px;font-weight:600;letter-spacing:6px;">${otp}</p>
          <p style="margin:0 0 8px;font-size:13px;line-height:20px;color:#6f6a61;">验证码 ${OTP_TTL_MINUTES} 分钟内有效，请勿将验证码分享给其他人。</p>
          <p style="margin:0;font-size:13px;line-height:20px;color:#6f6a61;">如果这不是你本人的操作，可以忽略此邮件。</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

/** Masks an address for logs: never write a full mailbox into worker logs. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  const head = local.slice(0, 1);
  return `${head}***@${domain}`;
}

export async function sendOtpEmail(
  env: Env,
  email: string,
  otp: string,
  purpose: OtpPurpose = "sign-in",
): Promise<void> {
  const { subject, text, html } = otpEmailContent(otp, purpose);

  if (!env.EMAIL || env.EMAIL_TRANSPORT === "log") {
    // Never log a live code outside local development.
    if (!isLocalDeployment(env)) {
      console.error(
        JSON.stringify({ event: "auth.otp.transport_missing", to: maskEmail(email) }),
      );
      throw new Error("Email transport is not configured for this deployment.");
    }

    console.log(
      JSON.stringify({
        event: "auth.otp.dev_delivery",
        to: maskEmail(email),
        otp,
      }),
    );
    return;
  }

  await env.EMAIL.send({
    to: email,
    from: { email: env.EMAIL_FROM, name: "DayTale" },
    subject,
    text,
    html,
  });
}
