import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// If the inline theme script in index.html changes, its CSP hash in
// vercel.json must be updated, or the browser will refuse to run it.
describe("Content-Security-Policy", () => {
  it("allows exactly the inline scripts in index.html", () => {
    const html = readFileSync("index.html", "utf8");
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    const hashes = scripts.map((s) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`);
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
    const csp: string = vercel.headers[0].headers.find((h: { key: string }) => h.key === "Content-Security-Policy").value;
    const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src"))!;
    for (const h of hashes) expect(scriptSrc).toContain(h);
    expect(scriptSrc).not.toContain("unsafe-inline");
  });
});
