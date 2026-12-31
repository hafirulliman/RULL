/** Dates are calendar dates (yyyy-mm-dd) in the user's local time zone. */

export type PeriodPreset = "this_month" | "last_month" | "last_3_months" | "last_6_months" | "this_year" | "last_year" | "custom";

export interface Period {
  preset: PeriodPreset;
  from: string;
  to: string;
}

export const periodLabels: Record<PeriodPreset, string> = {
  this_month: "This month",
  last_month: "Last month",
  last_3_months: "Last 3 months",
  last_6_months: "Last 6 months",
  this_year: "This year",
  last_year: "Last year",
  custom: "Custom range",
};

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function today(): string {
  return toISODate(new Date());
}

/** The current local time as "HH:MM" (for a time input). */
export function nowTime(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "14:30" or "14:30:00" → "2:30 PM". Empty for a missing time. */
export function formatTime(time: string | null | undefined): string {
  const m = time ? /^(\d{2}):(\d{2})/.exec(time) : null;
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function endOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0);
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Resolve a preset to concrete dates ("this month" = 1st → last day). */
export function resolvePeriod(preset: PeriodPreset, now = new Date(), custom?: { from: string; to: string }): Period {
  const som = startOfMonth(now);
  switch (preset) {
    case "this_month":
      return { preset, from: toISODate(som), to: toISODate(endOfMonth(now)) };
    case "last_month": {
      const lm = addMonths(som, -1);
      return { preset, from: toISODate(lm), to: toISODate(endOfMonth(lm)) };
    }
    case "last_3_months":
      return { preset, from: toISODate(addMonths(som, -2)), to: toISODate(endOfMonth(now)) };
    case "last_6_months":
      return { preset, from: toISODate(addMonths(som, -5)), to: toISODate(endOfMonth(now)) };
    case "this_year":
      return { preset, from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
    case "last_year":
      return { preset, from: `${now.getFullYear() - 1}-01-01`, to: `${now.getFullYear() - 1}-12-31` };
    case "custom": {
      const from = custom?.from ?? toISODate(som);
      const to = custom?.to ?? toISODate(endOfMonth(now));
      return from <= to ? { preset, from, to } : { preset, from: to, to: from };
    }
  }
}

/** Months (1st of each) covered by a range, inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let d = startOfMonth(parseISODate(from));
  const end = startOfMonth(parseISODate(to));
  while (d <= end && out.length < 120) {
    out.push(toISODate(d));
    d = addMonths(d, 1);
  }
  return out;
}

const dayFmt = new Intl.DateTimeFormat("en-MY", { weekday: "short", day: "numeric", month: "short" });
const dayYearFmt = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric" });
const monthFmt = new Intl.DateTimeFormat("en-MY", { month: "short" });
const monthYearFmt = new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric" });

const dayMonthFmt = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "long" });
const dayMonthYearFmt = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "long", year: "numeric" });
const weekdayFmt = new Intl.DateTimeFormat("en-MY", { weekday: "long" });

/** Day heading: "31 December, Thursday" (the year is added when it is not this year). */
export function formatDay(iso: string, now = new Date()): string {
  const d = parseISODate(iso);
  const date = d.getFullYear() === now.getFullYear() ? dayMonthFmt.format(d) : dayMonthYearFmt.format(d);
  return `${date}, ${weekdayFmt.format(d)}`;
}

/** Short day for a row: "Thu, 31 Dec" (with the year when it is not this year). */
export function formatDayShort(iso: string, now = new Date()): string {
  const d = parseISODate(iso);
  return d.getFullYear() === now.getFullYear() ? dayFmt.format(d) : dayYearFmt.format(d);
}

export const formatDate = (iso: string) => dayYearFmt.format(parseISODate(iso));
export const formatMonthShort = (iso: string) => monthFmt.format(parseISODate(iso));
export const formatMonthLong = (iso: string) => monthYearFmt.format(parseISODate(iso));

/** Whole days from today until `iso` (negative = past). */
export function daysUntil(iso: string, now = new Date()): number {
  const a = parseISODate(toISODate(now)).getTime();
  const b = parseISODate(iso).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** ISO date shifted by whole days (local calendar). */
export function addDaysISO(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}
