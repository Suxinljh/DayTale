import type { ReactNode } from "react";

interface AuthLayoutProps {
  children: ReactNode;
}

/** Logo tile + wordmark. Shared by every step of the auth flow. */
export function AuthBrand() {
  return (
    <div className="flex items-center gap-4">
      <img
        src="/brand/logo-tile.png"
        alt=""
        width={84}
        height={84}
        className="size-[84px] shrink-0"
      />
      <div>
        <p className="text-[34px] font-medium leading-none tracking-tight">DayTale</p>
        <p className="mt-2.5 text-[14px] text-neutral-450">私人照片日记</p>
      </div>
    </div>
  );
}

/**
 * Shared shell for /login, /register and /forgot-password. Grayscale gradient
 * field (neutral-600 → 1000), editorial statement on the left, form column on
 * the right. Layout follows the reference: corner meta type, one vertical
 * label, form column roughly 30% from the right edge.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="auth-scope relative min-h-dvh overflow-hidden bg-neutral-1000 text-neutral-0">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="auth-canvas absolute inset-0" />
        <div className="auth-lift absolute inset-y-0 right-0 w-full max-w-[860px] translate-x-[18%]" />
        <div className="grain absolute inset-0" />
        <div className="absolute inset-x-0 top-0 h-px bg-bone-a200" />
      </div>

      <p className="absolute top-5 left-5 z-10 text-[10px] tracking-[0.34em] text-neutral-450 uppercase sm:top-8 sm:left-8">
        Personal Photo Journal
      </p>

      <p className="absolute bottom-8 left-8 z-10 hidden text-[10px] tracking-[0.34em] text-neutral-200/70 uppercase lg:block">
        Albums / Moments / Photos
      </p>

      <p className="absolute top-1/2 right-6 z-10 hidden -translate-y-1/2 rotate-180 text-[10px] tracking-[0.4em] text-neutral-450 uppercase [writing-mode:vertical-rl] xl:block">
        Every day has a story
      </p>

      <div className="relative z-10 mx-auto grid min-h-dvh w-full max-w-[1360px] lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        <aside className="hidden flex-col justify-center px-10 py-24 lg:flex xl:px-16">
          <div className="max-w-[520px]">
            <h1 className="font-display text-[clamp(3.2rem,4.6vw,4.5rem)] leading-[1.02] font-light tracking-[-0.03em]">
              每一天，
              <br />
              <span className="text-neutral-450">都有故事。</span>
            </h1>
          </div>
        </aside>

        <main className="flex min-h-dvh items-center justify-center px-5 py-16 sm:px-8 lg:py-14">
          <div className="w-full max-w-[460px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
