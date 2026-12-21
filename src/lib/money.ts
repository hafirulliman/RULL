/**
 * Money helpers.
 *
 * Rules:
 *  - The browser never does arithmetic on amounts with floating point.
 *    Totals, balances and summaries are computed in PostgreSQL (numeric).
 *  - When the UI must add amounts (e.g. totalling account balances per
 *    currency), it uses BigInt in units of 1/10,000 — the database precision.
 *  - Amounts typed by the user are validated and sent as decimal STRINGS, so
 *    "12.30" reaches the database exactly.
 */

const SCALE = 4; // numeric(19,4)
const SCALE_FACTOR = 10n ** BigInt(SCALE);
const MAX_ABS = 10n ** 15n * SCALE_FACTOR; // amounts up to 1,000,000,000,000,000

/** Number of decimal places a currency uses (MYR 2, KRW 0, JPY 0, …). */
export function currencyDecimals(currency: string): number {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** Convert a decimal value (number from the API or string) to scaled BigInt. */
export function toUnits(value: number | string | null | undefined): bigint {
  if (value === null || value === undefined || value === "") return 0n;
  const s = typeof value === "number" ? value.toFixed(SCALE) : value.trim();
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`Invalid decimal: ${s}`);
  const frac = (m[3] ?? "").padEnd(SCALE, "0").slice(0, SCALE);
  const units = BigInt(m[2]!) * SCALE_FACTOR + BigInt(frac || "0");
  return m[1] ? -units : units;
}

/** Scaled BigInt back to a plain decimal string ("-1234.5000"). */
export function fromUnits(units: bigint): string {
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const int = abs / SCALE_FACTOR;
  const frac = (abs % SCALE_FACTOR).toString().padStart(SCALE, "0");
  return `${neg ? "-" : ""}${int}.${frac}`;
}

/** Exact sum of decimal values. Returns a decimal string. */
export function sumAmounts(values: Array<number | string | null | undefined>): string {
  return fromUnits(values.reduce<bigint>((acc, v) => acc + toUnits(v), 0n));
}

export function compareAmounts(a: number | string, b: number | string): number {
  const d = toUnits(a) - toUnits(b);
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}

export type ParsedAmount = { ok: true; value: string } | { ok: false; error: string };

/**
 * Validate an amount typed by the user. Accepts "1,234.50", "1234.5", "  12 ".
 * Rejects negatives (direction comes from the transaction type), zero, too
 * many decimals for the currency, and absurd sizes.
 */
export function parseAmountInput(
  input: string,
  currency: string,
  opts: { allowZero?: boolean; allowNegative?: boolean } = {},
): ParsedAmount {
  const raw = input.replace(/[\s,]/g, "");
  if (raw === "") return { ok: false, error: "Enter an amount." };
  const m = /^(-)?(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!m) return { ok: false, error: "Enter a valid number, e.g. 12.50" };
  if (m[1] && !opts.allowNegative) return { ok: false, error: "Enter a positive amount." };
  const decimals = currencyDecimals(currency);
  const frac = m[3] ?? "";
  if (frac.length > decimals) {
    return {
      ok: false,
      error: decimals === 0 ? `${currency} amounts have no decimals.` : `Use at most ${decimals} decimal places.`,
    };
  }
  const value = `${m[1] ?? ""}${BigInt(m[2]!)}${frac ? `.${frac}` : ""}`;
  const units = toUnits(value);
  if (units === 0n && !opts.allowZero) return { ok: false, error: "Amount must be more than zero." };
  if ((units < 0n ? -units : units) >= MAX_ABS) return { ok: false, error: "That amount is too large." };
  return { ok: true, value };
}

/** Value suitable for an <input> when editing (no grouping, currency decimals). */
export function amountToInput(value: number | string, currency: string): string {
  const units = toUnits(value);
  const decimals = currencyDecimals(currency);
  const s = fromUnits(units);
  const [int, frac = ""] = s.split(".");
  const trimmed = frac.slice(0, decimals).replace(/0+$/, "");
  return trimmed ? `${int}.${trimmed.padEnd(Math.min(decimals, 2), "0")}` : int!;
}

const formatters = new Map<string, Intl.NumberFormat>();
function formatter(currency: string, compact: boolean): Intl.NumberFormat {
  const key = `${currency}|${compact}`;
  let f = formatters.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat("en-MY", {
        style: "currency",
        currency,
        currencyDisplay: "narrowSymbol",
        notation: compact ? "compact" : "standard",
        maximumFractionDigits: compact ? 1 : undefined,
      });
    } catch {
      f = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 2 });
    }
    formatters.set(key, f);
  }
  return f;
}

/**
 * Format for display, e.g. RM1,234.50 / ₩31,000. Formatting a JS number is
 * display-only and exact for any realistic amount (< 10^13).
 */
export function formatMoney(
  value: number | string | null | undefined,
  currency: string,
  opts: { compact?: boolean; sign?: "auto" | "always" | "never" } = {},
): string {
  const n = Number(fromUnits(toUnits(value ?? 0)));
  const f = formatter(currency, !!opts.compact);
  const abs = f.format(Math.abs(n));
  const sign = opts.sign ?? "auto";
  if (sign === "never" || n === 0) return abs;
  if (n < 0) return `−${abs}`;
  return sign === "always" ? `+${abs}` : abs;
}

/** Currency symbol on its own, e.g. "RM", "₩". */
export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat("en-MY", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}
