import { forwardRef, useId, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string | null }>(
  function Textarea({ label, error, className, id, ...rest }, ref) {
    const autoId = useId();
    const tid = id ?? autoId;
    return (
      <div className={cn("space-y-1.5", className)}>
        <label htmlFor={tid} className="block text-sm font-medium">
          {label}
        </label>
        <textarea
          ref={ref}
          id={tid}
          rows={3}
          className={cn(
            "w-full resize-none rounded-xl border bg-card px-3.5 py-3 text-[15px] placeholder:text-subtle focus:outline-none focus:ring-4",
            error ? "border-negative focus:ring-negative/15" : "border-border-strong focus:border-brand focus:ring-brand/15",
          )}
          {...rest}
        />
        {error && <p className="text-sm text-negative">{error}</p>}
      </div>
    );
  },
);
