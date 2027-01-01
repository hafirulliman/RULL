/**
 * A small calculator for the amount box: + − × ÷ on decimal numbers, with the
 * usual order (× and ÷ before + and −). Worked out exactly with fractions, so
 * 0.1 + 0.2 is 0.30, then rounded to sen (half up).
 */

const OPS = "+-*/";

/** True when the text is a sum to work out rather than a plain amount. */
export function isExpression(text: string): boolean {
  return /\d\s*[+\-*/×÷x]\s*[\d.]/.test(normalize(text));
}

function normalize(text: string): string {
  return text.replace(/,/g, "").replace(/[×x]/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
}

type Frac = { n: bigint; d: bigint };

function toFrac(s: string): Frac | null {
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") return null;
  const [i = "", f = ""] = s.split(".");
  return { n: BigInt((i || "0") + f), d: 10n ** BigInt(f.length) };
}

const add = (a: Frac, b: Frac): Frac => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const mul = (a: Frac, b: Frac): Frac => ({ n: a.n * b.n, d: a.d * b.d });

/**
 * Works out `text` and returns the result as a plain 2-decimal string such as
 * "66.40", or null when it cannot (a typo, dividing by zero).
 */
export function evaluate(text: string): string | null {
  const s = normalize(text);
  if (!s || OPS.includes(s[s.length - 1]!)) return null;
  // Split into numbers and operators; a leading minus belongs to the first number.
  const tokens = s.match(/(\d*\.?\d+|\d+\.)|[+\-*/]/g);
  if (!tokens || tokens.join("") !== s) return null;
  let sign = 1n;
  let k = 0;
  if (tokens[0] === "-") { sign = -1n; k = 1; }
  const first = toFrac(tokens[k] ?? "");
  if (!first) return null;
  let term: Frac = { n: first.n * sign, d: first.d };
  let total: Frac = { n: 0n, d: 1n };
  for (k++; k < tokens.length; k += 2) {
    const op = tokens[k]!;
    const num = toFrac(tokens[k + 1] ?? "");
    if (!OPS.includes(op) || !num) return null;
    if (op === "*") term = mul(term, num);
    else if (op === "/") {
      if (num.n === 0n) return null;
      term = mul(term, { n: num.d, d: num.n });
    } else {
      total = add(total, term);
      term = op === "-" ? { n: -num.n, d: num.d } : num;
    }
  }
  total = add(total, term);
  // Round to sen, half away from zero.
  const neg = total.n < 0n !== total.d < 0n;
  const n = total.n < 0n ? -total.n : total.n;
  const d = total.d < 0n ? -total.d : total.d;
  const sen = (n * 100n * 2n + d) / (2n * d);
  const str = `${sen / 100n}.${String(sen % 100n).padStart(2, "0")}`;
  return neg && sen !== 0n ? `-${str}` : str;
}
