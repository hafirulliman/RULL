import { ChevronDown } from "lucide-react";
import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  label?: string;
  error?: string | null;
  hint?: ReactNode;
  size?: "md" | "sm";
}

/** Native <select>: best on iPhone (system picker wheel). */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, hint, className, id, children, size = "md", ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={cn(label && "space-y-1.5", className)}>
      {label && (
        <label htmlFor={selectId} className="block text-sm font-medium">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          className={cn(
            "w-full appearance-none rounded-xl border bg-card pl-3.5 pr-9 text-fg focus:outline-none focus:ring-4",
            size === "md" ? "h-12 text-[15px]" : "h-10 text-sm",
            error ? "border-negative focus:ring-negative/15" : "border-border-strong focus:border-brand focus:ring-brand/15",
          )}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
      </div>
      {error ? <p className="text-sm text-negative">{error}</p> : hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
});
