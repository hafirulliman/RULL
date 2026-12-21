import { CalendarRange } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { periodLabels, type PeriodPreset } from "@/lib/dates";

export type PeriodChoice = PeriodPreset | "all";

/** Preset periods with a custom range behind the last option. */
export function PeriodPicker({
  value,
  onChange,
  from,
  to,
  onCustomChange,
  allowAll,
}: {
  value: PeriodChoice;
  onChange: (v: PeriodChoice) => void;
  from: string;
  to: string;
  onCustomChange: (from: string, to: string) => void;
  allowAll?: boolean;
}) {
  const presets = Object.keys(periodLabels) as PeriodPreset[];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <CalendarRange className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" />
        <Select
          size="sm"
          aria-label="Period"
          value={value}
          onChange={(e) => onChange(e.target.value as PeriodChoice)}
          className="[&_select]:pl-9 [&_select]:font-medium"
        >
          {allowAll && <option value="all">All time</option>}
          {presets.map((p) => (
            <option key={p} value={p}>
              {periodLabels[p]}
            </option>
          ))}
        </Select>
      </div>
      {value === "custom" && (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="From date"
            value={from}
            onChange={(e) => e.target.value && onCustomChange(e.target.value, to)}
            className="h-10 rounded-xl border border-border-strong bg-card px-2.5 text-sm"
          />
          <span className="text-sm text-muted">to</span>
          <input
            type="date"
            aria-label="To date"
            value={to}
            onChange={(e) => e.target.value && onCustomChange(from, e.target.value)}
            className="h-10 rounded-xl border border-border-strong bg-card px-2.5 text-sm"
          />
        </div>
      )}
    </div>
  );
}
