import { useId } from "react";
import { cn } from "@/lib/cn";
import { CURRENCY_SYMBOL } from "@/lib/money";

/** Large amount entry with an "RM" prefix; decimal keypad on iPhone. */
export function AmountInput({
  value,
  onChange,
  label = "Amount",
  error,
  size = "lg",
  allowNegative,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  error?: string | null;
  size?: "lg" | "md";
  allowNegative?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cn("block font-medium", size === "lg" ? "text-xs uppercase tracking-wide text-muted" : "text-sm")}>
        {label}
      </label>
      <div
        className={cn(
          "flex items-center gap-2 rounded-2xl border bg-card px-4 focus-within:ring-4",
          size === "lg" ? "h-16" : "h-12 rounded-xl",
          error ? "border-negative focus-within:ring-negative/15" : "border-border-strong focus-within:border-brand focus-within:ring-brand/15",
        )}
      >
        <span className={cn("font-semibold text-muted", size === "lg" ? "text-xl" : "text-[15px]")}>{CURRENCY_SYMBOL}</span>
        <input
          id={id}
          inputMode={allowNegative ? "text" : "decimal"}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="0.00"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ""))}
          aria-invalid={error ? true : undefined}
          className={cn(
            "min-w-0 flex-1 bg-transparent font-semibold tabular placeholder:text-subtle focus:outline-none",
            size === "lg" ? "text-[28px] tracking-tight" : "text-[15px]",
          )}
        />
      </div>
      {error && <p className="text-sm text-negative">{error}</p>}
    </div>
  );
}
