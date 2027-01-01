import { MoreHorizontal, Plus } from "lucide-react";
import { Fragment, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { RullLogo, RullIcon } from "@/components/brand/Logo";
import { Dialog } from "@/components/ui/Dialog";
import { OfflineBanner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { ThemeSync } from "@/features/theme/ThemeSync";
import { TransactionSheetProvider, useTransactionSheet } from "@/features/transactions/TransactionSheet";
import { useWs } from "@/lib/wsQuery";
import { WorkspaceSwitcherMenu, WorkspaceSwitcherSheet } from "@/features/workspaces/WorkspaceSwitcher";
import { RemindersButton } from "@/features/notifications/RemindersButton";
import { TrainingBanner } from "@/features/training/TrainingBanner";
import { UserMenu } from "./UserMenu";
import { navItems } from "./nav";

function isActive(pathname: string, to: string) {
  return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);
}

function Sidebar() {
  const { pathname } = useLocation();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-border bg-bg pl-safe lg:flex">
      <div className="flex items-center justify-between gap-2 pb-5 pl-6 pr-3 pt-6">
        <RullLogo height={30} />
        <RemindersButton />
      </div>
      <div className="space-y-3 px-4">
        <WorkspaceSwitcherMenu />
        <SidebarAdd />
      </div>
      <nav className="mt-6 flex-1 space-y-0.5 overflow-y-auto px-4" aria-label="Main">
        {navItems.map(({ to, label, icon: Icon }) => {
          const active = isActive(pathname, to);
          return (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={cn(
                "group flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors",
                active ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-surface hover:text-fg",
              )}
            >
              <Icon className={cn("size-5", active ? "text-brand" : "text-subtle group-hover:text-fg")} strokeWidth={1.9} />
              {label}
            </NavLink>
          );
        })}
      </nav>
      <div className="border-t border-border p-4">
        <UserMenu />
      </div>
    </aside>
  );
}

function SidebarAdd() {
  const { canEdit } = useWs();
  const sheet = useTransactionSheet();
  if (!canEdit) return null;
  return (
    <button
      type="button"
      onClick={() => sheet.openNew()}
      className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-solid text-[15px] font-semibold text-brand-fg shadow-sm transition-colors hover:bg-brand-solid-hover"
    >
      <Plus className="size-[18px]" strokeWidth={2.4} />
      Add transaction
    </button>
  );
}

function TopBar() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/85 pt-safe backdrop-blur-xl lg:hidden">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <WorkspaceSwitcherSheet />
        <div className="flex items-center gap-1">
          <RullIcon size={30} className="mr-1 hidden min-[400px]:block" />
          <RemindersButton />
          <UserMenu compact />
        </div>
      </div>
    </header>
  );
}

function BottomNav() {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const primary = navItems.filter((i) => i.primary);
  const secondary = navItems.filter((i) => !i.primary);
  const moreActive = secondary.some((i) => isActive(pathname, i.to));
  const { canEdit } = useWs();
  const sheet = useTransactionSheet();

  const tab = "flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-[11px] font-medium";

  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-bg/90 pb-safe backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto flex h-16 max-w-lg px-2">
          {primary.map(({ to, label, icon: Icon }, i) => {
            const active = isActive(pathname, to);
            return (
              <Fragment key={to}>
                {i === 2 && canEdit && (
                  <div className="flex flex-1 items-center justify-center">
                    <button
                      type="button"
                      onClick={() => sheet.openNew()}
                      aria-label="Add transaction"
                      data-intro-target
                      className="grid size-12 -translate-y-1 place-items-center rounded-2xl bg-brand-solid text-brand-fg shadow-[0_6px_16px_-4px] shadow-brand/50 transition-transform active:scale-95"
                    >
                      <Plus className="size-6" strokeWidth={2.4} />
                    </button>
                  </div>
                )}
                <NavLink to={to} end={to === "/"} className={cn(tab, active ? "text-brand-solid dark:text-brand" : "text-subtle")}>
                  <Icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.8} />
                  {label === "Transactions" ? "Activity" : label === "Dashboard" ? "Home" : label}
                </NavLink>
              </Fragment>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(tab, moreActive ? "text-brand-solid dark:text-brand" : "text-subtle")}
            aria-haspopup="dialog"
          >
            <MoreHorizontal className="size-[22px]" strokeWidth={moreActive ? 2.2 : 1.8} />
            More
          </button>
        </div>
      </nav>
      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="grid grid-cols-2 gap-2">
          {secondary.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMoreOpen(false)}
              className={({ isActive: a }) =>
                cn(
                  "flex h-20 flex-col justify-between rounded-2xl border p-3.5 text-[15px] font-medium",
                  a ? "border-brand/30 bg-brand-soft text-brand-ink" : "border-border bg-card hover:bg-surface",
                )
              }
            >
              <Icon className="size-5 text-brand" strokeWidth={1.9} />
              {label}
            </NavLink>
          ))}
        </div>
      </Dialog>
    </>
  );
}

export function AppShell() {
  return (
    <TransactionSheetProvider>
    <div className="min-h-dvh bg-bg">
      <ThemeSync />
      <OfflineBanner />
      <Sidebar />
      <TopBar />
      <main className="pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-72">
        <div className="pl-safe pr-safe">
          <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-5 sm:px-6 lg:px-10 lg:pt-10">
            <TrainingBanner />
            <Outlet />
          </div>
        </div>
      </main>
      <BottomNav />
    </div>
    </TransactionSheetProvider>
  );
}
