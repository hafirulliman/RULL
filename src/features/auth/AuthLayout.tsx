import type { ReactNode } from "react";
import { LumaIcon, LumaWordmark } from "@/components/brand/Logo";

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-bg pt-safe pb-safe">
      {/* soft brand glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-brand/15 blur-3xl dark:bg-brand/10"
      />
      <main className="relative mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-6 py-10">
        <div className="mb-10 flex flex-col items-center gap-5 animate-rise">
          <LumaIcon size={76} className="shadow-pop" />
          <LumaWordmark height={26} />
        </div>
        <div className="animate-rise [animation-delay:60ms]">
          <h1 className="text-center text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-center text-sm text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
        <p className="mt-12 text-center text-xs text-subtle">Private finance workspace · Invitation only</p>
      </main>
    </div>
  );
}
