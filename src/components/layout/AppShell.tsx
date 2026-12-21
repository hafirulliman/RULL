import { MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { LumaLockup, LumaIcon } from "@/components/brand/Logo";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { ThemeSync } from "@/features/theme/ThemeSync";
import { WorkspaceSwitcherMenu, WorkspaceSwitcherSheet } from "@/features/workspaces/WorkspaceSwitcher";
import { UserMenu } from "./UserMenu";
import { navItems } from "./nav";

function isActive(pathname: string, to: string) {
  return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);
}

function Sidebar() {
  const { pathname } = useLocation();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-border bg-bg pl-safe lg:flex">
      <div className="px-6 pb-5 pt-7">
        <LumaLockup />
      </div>
      <div className="px-4">
        <WorkspaceSwitcherMenu />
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

function TopBar() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/85 pt-safe backdrop-blur-xl lg:hidden">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <WorkspaceSwitcherSheet />
        <div className="flex items-center gap-1">
          <LumaIcon size={30} className="hidden min-[400px]:block" />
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

  const tab = "flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-[11px] font-medium";

  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-bg/90 pb-safe backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto flex h-16 max-w-lg px-2">
          {primary.map(({ to, label, icon: Icon }) => {
            const active = isActive(pathname, to);
            return (
              <NavLink key={to} to={to} end={to === "/"} className={cn(tab, active ? "text-brand" : "text-subtle")}>
                <Icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.8} />
                {label === "Transactions" ? "Activity" : label === "Dashboard" ? "Home" : label}
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(tab, moreActive ? "text-brand" : "text-subtle")}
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
    <div className="min-h-dvh bg-bg">
      <ThemeSync />
      <Sidebar />
      <TopBar />
      <main className="pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-72">
        <div className="pl-safe pr-safe">
          <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-5 sm:px-6 lg:px-10 lg:pt-10">
            <Outlet />
          </div>
        </div>
      </main>
      <BottomNav />
    </div>
  );
}
