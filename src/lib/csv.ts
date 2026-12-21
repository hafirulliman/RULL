/**
 * CSV writer (RFC 4180) for exports.
 *
 * - Fields containing a comma, quote, CR or LF are quoted; quotes are doubled.
 * - Rows end with CRLF and the file starts with a UTF-8 BOM so Excel opens
 *   non-ASCII text (e.g. "₩", Malay/Korean names) correctly.
 * - Formula injection guard: a text cell that starts with = + - @ TAB or CR
 *   is prefixed with an apostrophe so spreadsheet apps show it as text instead
 *   of running it. Numbers are written by the caller as plain decimal strings
 *   and passed with `{ number: true }` semantics via `CsvCell` so negatives
 *   like "-12.50" stay numeric.
 */

export type CsvCell = string | number | null | undefined | { num: string };

const DANGEROUS = /^[=+\-@\t\r]/;

export function csvField(cell: CsvCell): string {
  let s: string;
  if (cell === null || cell === undefined) s = "";
  else if (typeof cell === "object") s = cell.num; // trusted numeric string
  else if (typeof cell === "number") s = String(cell);
  else s = DANGEROUS.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: CsvCell[][]): string {
  return "\uFEFF" + rows.map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}
