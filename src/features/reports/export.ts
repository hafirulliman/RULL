/**
 * Turns a ReportDoc into a CSV, Excel or PDF file in the browser.
 * The Excel and PDF libraries are loaded only when an export is requested,
 * so they never slow down the rest of the app.
 */
import { toCsv, type CsvCell } from "@/lib/csv";
import { formatDate } from "@/lib/dates";
import { currencyDecimals, formatPlain, toCurrencyDecimal } from "@/lib/money";
import type { ExportFormat } from "./api";
import { cellCurrency, periodText, reportFileName, type ReportColumn, type ReportDoc } from "./model";

const DISCLAIMER = "Prepared from your own records in LUMA. Not an official or audited statement.";

const moneyLabel = (doc: ReportDoc, c: ReportColumn) => (c.kind === "money" && doc.kind !== "transactions" ? `${c.label} (${doc.currency})` : c.label);

/* --------------------------------------------------------------------- CSV */

export function reportToCsv(doc: ReportDoc): string {
  const header: CsvCell[] = doc.columns.map((c) => moneyLabel(doc, c));
  const body = doc.rows.map((r) =>
    r.cells.map((v, i): CsvCell => {
      const kind = doc.columns[i]!.kind;
      if (v === null || v === "") return null;
      if (kind === "money") return { num: toCurrencyDecimal(v, cellCurrency(doc, r, i)) };
      if (kind === "percent" || kind === "int") return { num: v };
      return v;
    }),
  );
  return toCsv([header, ...body]);
}

/* -------------------------------------------------------------------- XLSX */

export async function reportToXlsx(doc: ReportDoc): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/universal-single-thread");
  type Cell = Record<string, unknown> | null;
  const width = doc.columns.length;
  const span = (value: string, extra: Record<string, unknown> = {}): Cell[] => [{ value, type: String, columnSpan: width, ...extra }, ...Array<Cell>(width - 1).fill(null)];
  const data: Cell[][] = [
    span(doc.title, { fontWeight: "bold", fontSize: 14 }),
    span(doc.workspace),
    span(`${periodText(doc.from, doc.to)}${doc.kind === "transactions" ? "" : ` · ${doc.currency}`}`),
    span(""),
  ];
  const headerRow = data.length;
  data.push(
    doc.columns.map((c) => ({
      value: moneyLabel(doc, c),
      type: String,
      fontWeight: "bold",
      align: c.kind === "text" || c.kind === "date" ? "left" : "right",
      bottomBorderStyle: "thin",
    })),
  );
  for (const r of doc.rows) {
    const bold = r.style === "subtotal" || r.style === "total" || r.style === "heading";
    data.push(
      r.cells.map((v, i): Cell => {
        const kind = doc.columns[i]!.kind;
        const base: Record<string, unknown> = {};
        if (bold) base.fontWeight = "bold";
        if (r.style === "muted") base.textColor = "#6b6b6b";
        if (r.style === "total") base.topBorderStyle = "thin";
        if (v === null || v === "") return Object.keys(base).length ? { ...base, value: null } : null;
        switch (kind) {
          case "money": {
            const cur = cellCurrency(doc, r, i);
            const d = currencyDecimals(cur);
            return { ...base, value: Number(toCurrencyDecimal(v, cur)), type: Number, format: d === 0 ? "#,##0" : `#,##0.${"0".repeat(d)}` };
          }
          case "percent":
            return { ...base, value: Number(v) / 100, type: Number, format: "0.0%" };
          case "int":
            return { ...base, value: Number(v), type: Number };
          case "date":
            return { ...base, value: new Date(`${v}T00:00:00Z`), type: Date, format: "yyyy-mm-dd" };
          default:
            return { ...base, value: v, type: String, indent: i === 0 && r.indent ? 1 : undefined };
        }
      }),
    );
  }
  data.push(span(""));
  for (const n of [...doc.notes, DISCLAIMER]) data.push(span(n, { textColor: "#555555", wrap: false }));
  data.push(span(`Generated ${formatDate(new Date().toISOString().slice(0, 10))}`, { textColor: "#555555" }));

  const columns = doc.columns.map((c) => ({ width: Math.round((c.width ?? 1) * (c.kind === "text" ? 14 : 16)) }));
  // The library's cell typing is a large union; the shapes above follow its README.
  return writeXlsxFile(data as never, { columns, sheet: doc.title.slice(0, 31), stickyRowsCount: headerRow + 1 }).toBlob();
}

/* --------------------------------------------------------------------- PDF */

/**
 * The PDF uses the built-in Helvetica font, which only covers Western
 * European characters (Windows-1252). Anything else (e.g. Korean names,
 * emoji) is replaced by "?" and a note says so, instead of printing garbage.
 */
const CP1252_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function pdfSafe(s: string): { text: string; replaced: boolean } {
  let replaced = false;
  const text = [...s]
    .map((ch) => {
      const c = ch.codePointAt(0)!;
      if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.includes(ch)) return ch;
      if (ch === "\n" || ch === "\t") return " ";
      replaced = true;
      return "?";
    })
    .join("");
  return { text, replaced };
}

async function loadImage(src: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const blob = await (await fetch(src)).blob();
    const data = await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result as string);
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(blob);
    });
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = data;
    });
    return { data, w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    return null;
  }
}

export async function reportToPdf(doc: ReportDoc): Promise<Blob> {
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([import("jspdf"), import("jspdf-autotable"), loadImage("/brand/luma-wordmark.png")]);
  const landscape = doc.columns.length > 7;
  const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: landscape ? "landscape" : "portrait" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 40;
  let replaced = false;
  const safe = (s: string) => {
    const r = pdfSafe(s);
    replaced ||= r.replaced;
    return r.text;
  };

  // Header: the LUMA wordmark exactly as supplied, scaled with its aspect ratio kept.
  let y = M;
  if (logo) {
    const h = 22;
    const w = (logo.w / logo.h) * h;
    pdf.addImage(logo.data, "PNG", M, y, w, h);
  }
  pdf.setFont("helvetica", "bold").setFontSize(16).setTextColor(20);
  pdf.text(safe(doc.title), W - M, y + 9, { align: "right" });
  pdf.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(90);
  pdf.text(safe(doc.workspace), W - M, y + 23, { align: "right" });
  y += 44;
  pdf.setFontSize(10).setTextColor(40);
  const sub = `${periodText(doc.from, doc.to)}${doc.kind === "transactions" ? "" : `  ·  Amounts in ${doc.currency}`}`;
  pdf.text(safe(sub), M, y);
  y += 12;

  const fmt = (v: string | null, c: ReportColumn, cur: string): string => {
    if (v === null || v === "") return "";
    switch (c.kind) {
      case "money":
        return formatPlain(v, cur);
      case "percent":
        return `${v}%`;
      case "date":
        return formatDate(v);
      default:
        return safe(v);
    }
  };

  const totalUnits = doc.columns.reduce((s, c) => s + (c.width ?? 1), 0);
  const avail = W - 2 * M;
  autoTable(pdf, {
    startY: y,
    margin: { left: M, right: M, top: M, bottom: 48 },
    head: [doc.columns.map((c) => safe(moneyLabel(doc, c)))],
    body: doc.rows.map((r) => r.cells.map((v, i) => (i === 0 && r.indent ? "   " : "") + fmt(v, doc.columns[i]!, cellCurrency(doc, r, i)))),
    theme: "plain",
    styles: { font: "helvetica", fontSize: landscape ? 7.5 : 9, cellPadding: { top: 3.5, bottom: 3.5, left: 4, right: 4 }, textColor: 30, overflow: "linebreak" },
    headStyles: { fontStyle: "bold", textColor: 60, lineWidth: { bottom: 0.8 }, lineColor: 120 },
    columnStyles: Object.fromEntries(
      doc.columns.map((c, i) => [i, { halign: c.kind === "text" || c.kind === "date" ? "left" : "right", cellWidth: (avail * (c.width ?? 1)) / totalUnits }]),
    ),
    didParseCell: (d) => {
      const col = doc.columns[d.column.index]!;
      if (d.section === "head") {
        d.cell.styles.halign = col.kind === "text" || col.kind === "date" ? "left" : "right";
        return;
      }
      const row = doc.rows[d.row.index];
      if (!row) return;
      if (row.style === "heading") {
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.textColor = 20;
        d.cell.styles.cellPadding = { top: 10, bottom: 3, left: 4, right: 4 };
      } else if (row.style === "subtotal") {
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.lineWidth = { top: 0.4 };
        d.cell.styles.lineColor = 180;
      } else if (row.style === "total") {
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.fillColor = 244;
        d.cell.styles.lineWidth = { top: 0.8 };
        d.cell.styles.lineColor = 90;
      } else if (row.style === "muted") {
        d.cell.styles.textColor = 120;
      }
    },
  });

  // Notes under the table.
  const lastY = (pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  let ny = lastY + 20;
  const notes = [...doc.notes];
  if (doc.truncated) notes.unshift(`Showing ${doc.truncated.shown} of ${doc.truncated.total} transactions.`);
  const noteLines = notes.map(safe);
  if (replaced) noteLines.push("Some characters this PDF font cannot show were replaced with \"?\". The CSV and Excel exports keep them.");
  pdf.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(80);
  for (const n of noteLines) {
    const lines = pdf.splitTextToSize(`•  ${n}`, W - 2 * M) as string[];
    if (ny + lines.length * 11 > H - 50) {
      pdf.addPage();
      ny = M;
    }
    pdf.text(lines, M, ny);
    ny += lines.length * 11 + 3;
  }

  // Footer on every page.
  const pages = pdf.getNumberOfPages();
  const generated = `Generated ${formatDate(new Date().toISOString().slice(0, 10))}`;
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(210).setLineWidth(0.5).line(M, H - 34, W - M, H - 34);
    pdf.setFontSize(7.5).setTextColor(110);
    pdf.text(`${DISCLAIMER}  ${generated}.`, M, H - 22);
    pdf.text(`Page ${p} of ${pages}`, W - M, H - 22, { align: "right" });
  }
  return pdf.output("blob");
}

/* ---------------------------------------------------------------- delivery */

const MIME: Record<ExportFormat, string> = {
  csv: "text/csv;charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

export async function buildExport(doc: ReportDoc, format: ExportFormat): Promise<File> {
  const name = reportFileName(doc, format);
  if (format === "csv") return new File([reportToCsv(doc)], name, { type: MIME.csv });
  const blob = format === "xlsx" ? await reportToXlsx(doc) : await reportToPdf(doc);
  return new File([blob], name, { type: MIME[format] });
}

/**
 * Save the file: on iPhone the share sheet ("Save to Files", Mail, …);
 * elsewhere a normal download.
 */
export async function deliverFile(file: File): Promise<"shared" | "downloaded" | "cancelled"> {
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  if (touch && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // fall through to a download
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return "downloaded";
}
