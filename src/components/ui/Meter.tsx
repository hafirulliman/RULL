import { cn } from "@/lib/cn";

/**
 * Ratio against a limit. The fill carries severity (brand → warning → over);
 * the track is a light step of the same colour so state reads across the bar.
 */
export function Meter({ percent, alertPercent = 80, label }: { percent: number; alertPercent?: number; label: string }) {
  const p = Math.max(0, percent);
  const state = p > 100 ? "over" : p >= alertPercent ? "warn" : "ok";
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, Math.round(p))}
      className={cn(
        "h-2 w-full overflow-hidden rounded-full",
        state === "ok" && "bg-brand-soft",
        state === "warn" && "bg-warning-soft",
        state === "over" && "bg-negative-soft",
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500",
          state === "ok" && "bg-brand",
          state === "warn" && "bg-warning",
          state === "over" && "bg-negative",
        )}
        style={{ width: `${Math.min(100, p)}%` }}
      />
    </div>
  );
}
