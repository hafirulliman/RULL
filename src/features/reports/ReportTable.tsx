import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cellCurrency, type ReportColumn, type ReportDoc } from "./model";

function display(v: string | null, col: ReportColumn, currency: string): string {
  if (v === null || v === "") return "";
  switch (col.kind) {
    case "money":
      return formatMoney(v, currency);
    case "percent":
      return `${v}%`;
    case "date":
      return formatDate(v);
    default:
      return v;
  }
}

/** Renders any ReportDoc as an accessible table; wide reports scroll sideways with the first column pinned. */
export function ReportTable({ doc }: { doc: ReportDoc }) {
  const wide = doc.columns.length > 5;
  return (
    <div className="-mx-5 overflow-x-auto" tabIndex={0} role="region" aria-label="Report table (scrolls sideways)">
      <table className={cn("w-full border-separate border-spacing-0 text-sm", wide && "min-w-[720px]")}>
        <caption className="sr-only">
          {doc.title}, {doc.workspace}
        </caption>
        <thead>
          <tr>
            {doc.columns.map((c, i) => (
              <th
                key={c.label}
                scope="col"
                className={cn(
                  "border-b border-border px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted whitespace-nowrap",
                  c.kind === "text" || c.kind === "date" ? "text-left" : "text-right",
                  i === 0 && "sticky left-0 bg-card pl-5",
                  i === doc.columns.length - 1 && "pr-5",
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {doc.rows.map((r, ri) => {
            const strong = r.style === "subtotal" || r.style === "total";
            return (
              <tr key={ri} className={cn(r.style === "total" && "bg-surface")}>
                {r.cells.map((v, i) => {
                  const col = doc.columns[i]!;
                  const Cell = i === 0 ? "th" : "td";
                  const text = display(v, col, cellCurrency(doc, r, i));
                  const negative = col.kind === "money" && v?.startsWith("-") && !/^-0(\.0*)?$/.test(v);
                  return (
                    <Cell
                      key={i}
                      scope={i === 0 ? "row" : undefined}
                      className={cn(
                        "px-3 py-2.5 align-top font-normal",
                        col.kind === "text" || col.kind === "date" ? "text-left" : "text-right tabular whitespace-nowrap",
                        col.kind === "date" && "whitespace-nowrap",
                        i === 0 && cn("sticky left-0 pl-5", r.style === "total" ? "bg-surface" : "bg-card"),
                        i === doc.columns.length - 1 && "pr-5",
                        r.indent && i === 0 && "pl-8",
                        r.style === "heading" && "pt-5 pb-1.5 text-[13px] font-semibold text-fg",
                        strong && "font-semibold",
                        r.style === "subtotal" && "border-t border-border",
                        r.style === "total" && "border-t-2 border-border-strong",
                        r.style === "muted" && "text-muted",
                        r.style !== "heading" && r.style !== "subtotal" && r.style !== "total" && ri > 0 && "border-t border-border/60",
                        negative && "text-negative",
                        col.kind === "text" && i > 0 && "max-w-56 truncate",
                      )}
                      title={col.kind === "text" && i > 0 && text.length > 30 ? text : undefined}
                    >
                      {text}
                    </Cell>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
