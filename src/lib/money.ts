/**
 * Money helpers. RULL works in Ringgit Malaysia (RM) only: there are no
 * other currencies and no exchange rates anywhere in the app.
 *
 * Rules:
 *  - The browser never does arithmetic on amounts with floating point.
 *    Totals, balances and summaries are computed in PostgreSQL (numeric).
 *  - When the UI must add amounts (e.g. totalling account balances), it uses BigInt in units of 1/10,000 — the database precision.
 *  - Amounts typed by the user are validated and sent as decimal STRINGS, so
 *    "12.30" reaches the database exactly.
 */

const SCALE = 4; // numeric(19,4)
const SCALE_FACTOR = 10n ** BigInt(SCALE);
const MAX_ABS = 10n ** 15n * SCALE_FACTOR; // amounts up to 1,000,000,000,000,000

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

/** Ringgit has 2 decimal places (sen). */
export const MONEY_DECIMALS = 2;
export const CURRENCY_SYMBOL = "RM";

/**
 * Validate an amount typed by the user. Accepts "1,234.50", "1234.5", "  12 ".
 * Rejects negatives (direction comes from the transaction type), zero, more
 * than 2 decimal places, and absurd sizes.
 */
export function parseAmountInput(
  input: string,
  opts: { allowZero?: boolean; allowNegative?: boolean } = {},
): ParsedAmount {
  const raw = input.replace(/[\s,]/g, "").replace(/^RM/i, "");
  if (raw === "") return { ok: false, error: "Enter an amount." };
  const m = /^(-)?(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!m) return { ok: false, error: "Enter a valid number, e.g. 12.50" };
  if (m[1] && !opts.allowNegative) return { ok: false, error: "Enter a positive amount." };
  const frac = m[3] ?? "";
  if (frac.length > MONEY_DECIMALS) return { ok: false, error: `Use at most ${MONEY_DECIMALS} decimal places.` };
  const value = `${m[1] ?? ""}${BigInt(m[2]!)}${frac ? `.${frac}` : ""}`;
  const units = toUnits(value);
  if (units === 0n && !opts.allowZero) return { ok: false, error: "Amount must be more than zero." };
  if ((units < 0n ? -units : units) >= MAX_ABS) return { ok: false, error: "That amount is too large." };
  return { ok: true, value };
}

/** Value suitable for an <input> when editing (no grouping, e.g. "12.30"). */
export function amountToInput(value: number | string): string {
  const s = fromUnits(toUnits(value));
  const [int, frac = ""] = s.split(".");
  const trimmed = frac.slice(0, MONEY_DECIMALS).replace(/0+$/, "");
  return trimmed ? `${int}.${trimmed.padEnd(MONEY_DECIMALS, "0")}` : int!;
}

const standard = new Intl.NumberFormat("en-MY", {
  style: "currency",
  currency: "MYR",
  currencyDisplay: "narrowSymbol",
});
const compactFormat = new Intl.NumberFormat("en-MY", {
  style: "currency",
  currency: "MYR",
  currencyDisplay: "narrowSymbol",
  notation: "compact",
  maximumFractionDigits: 1,
});

/**
 * Format for display, e.g. RM1,234.50. Formatting a JS number is
 * display-only and exact for any realistic amount (< 10^13).
 */
export function formatMoney(
  value: number | string | null | undefined,
  opts: { compact?: boolean; sign?: "auto" | "always" | "never" } = {},
): string {
  const n = Number(fromUnits(toUnits(value ?? 0)));
  const abs = (opts.compact ? compactFormat : standard).format(Math.abs(n));
  const sign = opts.sign ?? "auto";
  if (sign === "never" || n === 0) return abs;
  if (n < 0) return `−${abs}`;
  return sign === "always" ? `+${abs}` : abs;
}

/**
 * Plain decimal string rounded to sen, e.g. "-1234.50". For exports: no
 * symbol, no thousands separators.
 */
export function toMoneyDecimal(value: number | string | null | undefined): string {
  const units = toUnits(value);
  const step = 10n ** BigInt(4 - MONEY_DECIMALS);
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const r = ((abs + step / 2n) / step) * step;
  const s = fromUnits(neg && r !== 0n ? -r : r);
  const [int, frac = ""] = s.split(".");
  return `${int}.${frac.slice(0, MONEY_DECIMALS)}`;
}

/** "1,234.50" / "-1,234.50" with ASCII minus and no symbol (PDF-safe). */
export function formatPlain(value: number | string | null | undefined): string {
  const s = toMoneyDecimal(value);
  const neg = s.startsWith("-");
  const [int, frac] = (neg ? s.slice(1) : s).split(".");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${grouped}${frac !== undefined ? `.${frac}` : ""}`;
}
