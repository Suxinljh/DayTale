import { ArrowLeft01FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";

import { LogoMark } from "@/components/brand/LogoMark";

const SUPPORT_EMAIL = "support@luckysuxin.top";

const STEPS = [
  {
    title: "在应用内删除",
    body: "打开 DayTale 客户端（Android 或 iOS），进入「设置 → 注销账号」，按提示输入当前密码并确认。这是最快的方式，提交后账号会退出登录，数据按下方时限清理。",
  },
  {
    title: "通过邮件申请",
    body: `如果已经无法登录，请用注册邮箱发送邮件到 ${SUPPORT_EMAIL}，标题写明「申请注销账号」，并说明你的注册邮箱。我们会在核实身份后处理。`,
  },
] as const;

/**
 * The public account-deletion page Google Play requires for an app that offers
 * account creation: reachable without signing in, it states both the in-app
 * path and the email fallback, and what deletion actually removes.
 */
export function AccountDeletionPage() {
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
          Account · deletion
        </p>
        <h1 className="mt-3 text-3xl">删除账号</h1>
        <p className="mt-5 text-[13px] leading-[1.9] text-neutral-450">
          你可以随时删除自己的 DayTale 账号。删除后账号及其中内容无法恢复，
          请先确认已经下载需要保留的照片。
        </p>

        <div className="mt-12 space-y-10">
          {STEPS.map((step, index) => (
            <section key={step.title} className="space-y-2">
              <h2 className="text-[17px] text-neutral-0">
                <span className="mr-2 text-neutral-450">{index + 1}.</span>
                {step.title}
              </h2>
              <p className="text-[13px] leading-[1.9] text-neutral-450">{step.body}</p>
            </section>
          ))}
        </div>

        <section className="mt-12 space-y-3">
          <h2 className="text-[17px] text-neutral-0">删除会清除什么</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] leading-[1.9] text-neutral-450">
            <li>账号信息：邮箱、密码哈希、昵称。</li>
            <li>全部相册、瞬间与照片文件，包括回收站里尚未到期的内容。</li>
            <li>上传记录、容量统计与登录会话。</li>
          </ul>
          <p className="text-[13px] leading-[1.9] text-neutral-450">
            提交后，服务器会在核验身份后的 7 个工作日内完成删除或匿名化；
            设备本地的照片副本不在账号内，卸载应用或清理缓存即可移除。 处理规则见
            <Link
              to="/privacy"
              className="mx-1 text-neutral-0 underline underline-offset-2"
            >
              隐私政策
            </Link>
            第六、七节。
          </p>
        </section>

        <div className="mt-16 border-t border-line pt-8 text-[12px] text-neutral-600">
          如对删除流程有疑问，请联系 {SUPPORT_EMAIL}。
        </div>
      </div>
    </div>
  );
}
