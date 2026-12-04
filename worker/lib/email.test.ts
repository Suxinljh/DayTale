import { describe, expect, it } from "vitest";

import { emailTransportReady, maskEmail, otpEmailContent } from "@worker/lib/email";
import type { Env } from "@worker/types";

const productionEnv = (patch: Partial<Env> = {}) =>
  ({ APP_BASE_URL: "https://daytale.luckysuxin.top", ...patch }) as Env;

describe("maskEmail", () => {
  it("keeps only the first character of the local part", () => {
    expect(maskEmail("someone@example.com")).toBe("s***@example.com");
  });

  it("never returns the full mailbox", () => {
    expect(maskEmail("someone@example.com")).not.toContain("someone");
  });

  it("handles a malformed address without throwing", () => {
    expect(maskEmail("not-an-address")).toBe("***");
  });
});

describe("otpEmailContent", () => {
  const { subject, text, html } = otpEmailContent("123456");

  it("carries the code in both the text and html bodies", () => {
    expect(text).toContain("123456");
    expect(html).toContain("123456");
  });

  it("states the 10-minute lifetime", () => {
    expect(text).toContain("10 分钟");
    expect(html).toContain("10 分钟");
  });

  it("uses the product subject line", () => {
    expect(subject).toBe("DayTale 登录验证码");
  });

  it("avoids style blocks that email clients strip", () => {
    expect(html).not.toContain("<style");
  });
});

describe("otpEmailContent for password reset", () => {
  const { subject, text, html } = otpEmailContent("654321", "forget-password");

  it("uses the reset subject line", () => {
    expect(subject).toBe("DayTale 重置密码验证码");
  });

  it("explains the reset in both bodies", () => {
    expect(text).toContain("重置");
    expect(html).toContain("重置");
    expect(text).not.toContain("登录或注册");
  });

  it("carries the code", () => {
    expect(text).toContain("654321");
    expect(html).toContain("654321");
  });
});

describe("emailTransportReady", () => {
  it("refuses to log codes in production without a binding", () => {
    expect(emailTransportReady(productionEnv())).toBe(false);
  });

  it("accepts a configured binding", () => {
    expect(emailTransportReady(productionEnv({ EMAIL: {} as never }))).toBe(true);
  });

  it("refuses a log-only transport in production", () => {
    expect(
      emailTransportReady(productionEnv({ EMAIL: {} as never, EMAIL_TRANSPORT: "log" })),
    ).toBe(false);
  });

  it("allows the log fallback on localhost", () => {
    expect(
      emailTransportReady({ APP_BASE_URL: "http://localhost:5173" } as Env),
    ).toBe(true);
  });
});
