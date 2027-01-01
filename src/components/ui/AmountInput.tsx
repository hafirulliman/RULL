import { Calculator, Delete } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { evaluate, isExpression } from "@/lib/calc";
import { cn } from "@/lib/cn";
import { CURRENCY_SYMBOL, formatMoney } from "@/lib/money";

/**
 * Large amount entry with an "RM" prefix; decimal keypad on iPhone.
 * With `calculator`, a button on the right opens a keypad with + − × ÷, and a
 * sum typed on the normal keyboard (e.g. 45+12.5) is worked out when leaving
 * the box.
 */
export function AmountInput({
  value,
  onChange,
  label = "Amount",
  error,
  size = "lg",
  allowNegative,
  autoFocus,
  calculator,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  error?: string | null;
  size?: "lg" | "md";
  allowNegative?: boolean;
  autoFocus?: boolean;
  calculator?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  // Focus without scrolling: inside a sheet that is still sliding up, a plain focus
  // makes the browser scroll the sheet and its title jumps out of view.
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const sum = calculator && isExpression(value) ? evaluate(value) : null;

  function settle() {
    if (sum !== null) onChange(sum);
  }
  function press(key: string) {
    if (key === "C") return onChange("");
    if (key === "⌫") return onChange(value.slice(0, -1));
    if (key === "=") {
      settle();
      setCalcOpen(false);
      return;
    }
    const last = value.slice(-1);
    const isOp = "+−×÷".includes(key);
    if (isOp) {
      if (!value) return; // no operator first
      if ("+−×÷-*/".includes(last)) return onChange(value.slice(0, -1) + key); // swap operator
    }
    if (key === ".") {
      const part = value.split(/[+−×÷\-*/]/).pop() ?? "";
      if (part.includes(".")) return;
      if (!part) return onChange(value + "0.");
    }
    onChange(value + key);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cn("block font-medium", size === "lg" ? "text-xs uppercase tracking-wide text-muted" : "text-sm")}>
        {label}
      </label>
      <div
        className={cn(
          "flex items-center gap-2 rounded-2xl border bg-card px-4 focus-within:ring-4",
          size === "lg" ? "h-16" : "h-12 rounded-xl",
          calculator && "pr-1.5",
          error ? "border-negative focus-within:ring-negative/15" : "border-border-strong focus-within:border-brand focus-within:ring-brand/15",
          calcOpen && !error && "border-brand ring-4 ring-brand/15",
        )}
      >
        <span className={cn("font-semibold text-muted", size === "lg" ? "text-xl" : "text-[15px]")}>{CURRENCY_SYMBOL}</span>
        <input
          id={id}
          inputMode={calcOpen ? "none" : allowNegative || calculator ? "text" : "decimal"}
          readOnly={calcOpen}
          autoComplete="off"
          ref={inputRef}
          data-autofocus={autoFocus ? "" : undefined}
          placeholder="0.00"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(calculator ? /[^\d.,+\-*/×÷x−]/g : /[^\d.,-]/g, ""))}
          onBlur={calculator && !calcOpen ? settle : undefined}
          aria-invalid={error ? true : undefined}
          className={cn(
            "min-w-0 flex-1 bg-transparent font-semibold tabular placeholder:text-subtle focus:outline-none",
            size === "lg" ? "text-[28px] tracking-tight" : "text-[15px]",
            calculator && value.length > 14 && "text-[20px]",
          )}
        />
        {calculator && (
          <button
            type="button"
            onClick={() => {
              if (calcOpen) settle();
              setCalcOpen(!calcOpen);
              inputRef.current?.blur();
            }}
            aria-expanded={calcOpen}
            aria-label={calcOpen ? "Close calculator" : "Open calculator"}
            className={cn(
              "grid size-12 shrink-0 place-items-center rounded-xl",
              calcOpen ? "bg-brand text-white" : "text-muted hover:bg-surface hover:text-fg",
            )}
          >
            <Calculator className="size-[22px]" />
          </button>
        )}
      </div>
      {calculator && isExpression(value) && (
        <p className={cn("text-right text-sm tabular", sum === null ? "text-negative" : "text-muted")} aria-live="polite">
          {sum === null ? "Can't work this out" : `= ${formatMoney(sum)}`}
        </p>
      )}
      {error && <p className="text-sm text-negative">{error}</p>}
      {calcOpen && (
        <div className="grid grid-cols-4 gap-2 pt-1" role="group" aria-label="Calculator">
          {["C", "÷", "×", "⌫", "7", "8", "9", "−", "4", "5", "6", "+", "1", "2", "3", "=", "0", "."].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              aria-label={{ "⌫": "Delete", C: "Clear", "−": "Minus", "÷": "Divide", "×": "Times", "+": "Plus", "=": "Equals" }[k] ?? k}
              className={cn(
                "grid h-12 select-none place-items-center rounded-xl text-[20px] font-semibold tabular active:scale-[0.97] transition-transform",
                k === "=" ? "row-span-2 h-auto bg-brand text-white" : "+−×÷".includes(k) ? "bg-brand-soft text-brand-ink" : k === "C" || k === "⌫" ? "bg-surface text-muted" : "bg-surface text-fg",
                k === "0" && "col-span-2",
              )}
            >
              {k === "⌫" ? <Delete className="size-5" /> : k}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
