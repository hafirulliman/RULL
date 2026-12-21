import { cn } from "@/lib/cn";

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; tone?: "positive" | "negative" | "neutral" }[];
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid gap-1 rounded-xl bg-surface p-1", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-10 rounded-lg text-sm font-semibold transition-colors",
              active ? "bg-card shadow-card" : "text-muted hover:text-fg",
              active && o.tone === "positive" && "text-positive",
              active && o.tone === "negative" && "text-brand-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
