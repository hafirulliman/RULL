import { LumaIcon, LumaWordmark } from "@/components/brand/Logo";

/** Shown when the Supabase environment variables are missing or unsafe. */
export function SetupRequiredPage({ problem }: { problem: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-8 px-6 py-12">
      <div className="flex items-center gap-3">
        <LumaIcon size={44} />
        <LumaWordmark height={20} />
      </div>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Configuration needed</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">{problem}</p>
      </div>
      <div className="rounded-card border border-border bg-surface p-5 text-sm leading-relaxed">
        <p className="font-medium">Required environment variables</p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-card p-3 text-xs">
          VITE_SUPABASE_URL=https://&lt;project-ref&gt;.supabase.co{"\n"}VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
        </pre>
        <p className="mt-3 text-muted">
          Local: put them in <code>.env.local</code>. Vercel: Project → Settings → Environment Variables, then redeploy. See{" "}
          <code>docs/SETUP.md</code>.
        </p>
      </div>
    </main>
  );
}
