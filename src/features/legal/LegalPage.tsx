import { ArrowLeft01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";

import { LogoMark } from "@/components/brand/LogoMark";

/**
 * Placeholder for the documents the sign-in flow links to (Sign PRD §6.1 C).
 * The legal copy has not been written yet — this page says so plainly rather
 * than inventing terms users would be asked to agree to.
 */
export function LegalPage({ kind }: { kind: "terms" | "privacy" }) {
  const title = kind === "terms" ? "用户协议" : "隐私政策";

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="app-canvas absolute inset-0" />
        <div className="grain absolute inset-0" />
      </div>

      <div className="mx-auto max-w-2xl px-6 py-24">
        <Link to="/login" className="flex w-max items-center gap-2.5">
          <LogoMark className="h-[26px] w-auto" />
          <span className="font-display text-[22px] leading-none text-neutral-0">
            DayTale
          </span>
        </Link>

        <p className="mt-14 text-[10px] tracking-[0.3em] text-neutral-450 uppercase">
          Legal · {kind}
        </p>
        <h1 className="mt-3 text-3xl">{title}</h1>
        <p className="mt-4 max-w-md text-[13px] leading-[1.9] text-neutral-450">
          该文档尚未发布。正式文本会在登录注册对外开放前放在这里。
        </p>

        <Link
          to="/login"
          className="mt-10 inline-flex items-center gap-1.5 text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
        >
          <HugeiconsIcon icon={ArrowLeft01FreeIcons} aria-hidden className="size-4" />
          返回登录
        </Link>
      </div>
    </div>
  );
}
