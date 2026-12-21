import { Landmark, Wallet } from "lucide-react";
import { Link } from "react-router";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfile } from "@/features/account/api";
import { kindLabel, roleLabel } from "@/features/workspaces/api";
import { WorkspaceIcon } from "@/features/workspaces/WorkspaceSwitcher";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardPage() {
  const profile = useProfile();
  const { active } = useWorkspace();
  const ws = active.workspace;
  const firstName = profile.data?.display_name.split(/\s+/)[0];

  return (
    <>
      <PageHeader
        title={profile.isPending ? greeting() : `${greeting()}${firstName ? `, ${firstName}` : ""}`}
        description={new Intl.DateTimeFormat("en-MY", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="relative overflow-hidden lg:col-span-2 animate-rise">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-gradient-to-br from-[#F2B33D]/30 to-brand/25 blur-2xl"
          />
          <div className="relative p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <WorkspaceIcon kind={ws.kind} className="size-11" />
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold tracking-tight">{ws.name}</p>
                <p className="text-sm text-muted">{kindLabel[ws.kind]}</p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <Badge tone="brand">Base currency · {ws.base_currency}</Badge>
              <Badge>{roleLabel[active.role]}</Badge>
              {ws.kind === "personal" && <Badge>Private to you</Badge>}
            </div>
            <p className="mt-6 text-sm text-muted">Total balance</p>
            <p className="mt-1 text-sm text-subtle">Appears once you add your first account.</p>
          </div>
        </Card>

        <Card className="animate-rise [animation-delay:40ms]">
          <CardHeader title="This month" description="Income, spending and savings" />
          <div className="space-y-3 p-5">
            {["Income", "Expenses", "Net savings"].map((l) => (
              <div key={l} className="flex items-center justify-between text-sm">
                <span className="text-muted">{l}</span>
                <Skeleton className="h-3 w-16 animate-none" />
              </div>
            ))}
            <p className="pt-1 text-xs text-subtle">Calculated from your transactions once they're recorded.</p>
          </div>
        </Card>

        <Card className="lg:col-span-3 animate-rise [animation-delay:80ms]">
          <EmptyState
            icon={ws.kind === "business" ? Landmark : Wallet}
            title="Your workspace is ready"
            description={
              <>
                Accounts, transactions and budgets are the next build phase. Until then, you can set up your profile,
                theme and workspaces in{" "}
                <Link to="/settings" className="font-medium text-brand-ink underline-offset-2 hover:underline">
                  Settings
                </Link>
                .
              </>
            }
          />
        </Card>
      </div>
    </>
  );
}
