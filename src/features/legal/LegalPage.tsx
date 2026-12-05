import { ArrowLeft01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";

import { LegalInline, LegalMarkdown } from "@/components/legal/legal-markdown";
import { splitLegalDocument } from "@/components/legal/legal-document";
import { LogoMark } from "@/components/brand/LogoMark";

import privacySource from "../../../docs/legal/隐私政策.md?raw";
import termsSource from "../../../docs/legal/用户协议.md?raw";

const DOCUMENTS = {
  terms: { title: "用户协议", eyebrow: "terms", source: termsSource },
  privacy: { title: "隐私政策", eyebrow: "privacy", source: privacySource },
} as const;

/**
 * The two documents the sign-in flow links to. The text lives in
 * `docs/legal/*.md` and is rendered from there, so the published page and the
 * reviewed file are the same content — there is no second copy to drift.
 *
 * The title and the version block are laid out by the page; the sections are
 * handed to the small Markdown renderer.
 */
export function LegalPage({ kind }: { kind: keyof typeof DOCUMENTS }) {
  const { title, eyebrow, source } = DOCUMENTS[kind];
  const { meta, body } = splitLegalDocument(source);

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="app-canvas absolute inset-0" />
        <div className="grain absolute inset-0" />
      </div>

      <div className="mx-auto max-w-3xl px-6 py-20 sm:py-24">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" className="flex w-max items-center gap-2.5">
            <LogoMark className="h-[26px] w-auto" />
            <span className="font-display text-[22px] leading-none text-neutral-0">
              DayTale
            </span>
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-[13px] text-neutral-450 transition-colors hover:text-neutral-0"
          >
            <HugeiconsIcon icon={ArrowLeft01FreeIcons} aria-hidden className="size-4" />
            返回登录
          </Link>
        </div>

        <p className="mt-14 text-[10px] tracking-[0.3em] text-neutral-450 uppercase">
          Legal · {eyebrow}
        </p>
        <h1 className="mt-3 text-3xl">{title}</h1>

        <div className="mt-5 space-y-1 text-[12px] leading-[1.9] text-neutral-450">
          {meta.map((line) => (
            <p key={line}>
              <LegalInline text={line} />
            </p>
          ))}
        </div>

        <LegalMarkdown source={body} />

        <div className="mt-16 border-t border-line pt-8 text-[12px] text-neutral-600">
          如对本文件有疑问，请通过上文载明的联系方式与我们联系。
        </div>
      </div>
    </div>
  );
}
