import { CircleAlert, Files, Link2, ReceiptText, Search, ShieldCheck, Upload } from "lucide-react";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { useWs } from "@/lib/wsQuery";
import { documentTypeLabel, useDocuments, useSignedUrls, useUploadFiles, type DocumentListRow, type DocumentType } from "./api";
import { DocThumb, FilePickButtons } from "./components";
import { DocumentDialog } from "./DocumentDialog";

function DocumentCard({ d, thumbUrl, onOpen }: { d: DocumentListRow; thumbUrl?: string; onOpen: () => void }) {
  const unlinked = d.link_count === 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group overflow-hidden rounded-card border border-border bg-card text-left shadow-card transition-shadow hover:shadow-pop focus-visible:ring-4 focus-visible:ring-brand/20"
    >
      <span className="relative block aspect-[4/5] overflow-hidden bg-surface">
        <DocThumb thumbUrl={thumbUrl} mime={d.cover_mime} alt="" className="transition-transform duration-300 group-hover:scale-[1.02]" />
        {(d.file_count ?? 0) > 1 && (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white">
            <Files className="size-3" /> {d.file_count}
          </span>
        )}
      </span>
      <span className="block p-3">
        <span className="block truncate text-sm font-semibold">{d.title || documentTypeLabel[d.doc_type ?? "receipt"]}</span>
        <span className="mt-0.5 flex items-center justify-between gap-2 text-[13px] text-muted">
          <span className="truncate">{d.document_date ? formatDate(d.document_date) : ""}</span>
          {d.total != null && d.currency && <span className="shrink-0 font-medium text-fg tabular">{formatMoney(d.total, d.currency)}</span>}
        </span>
        <span className="mt-2 flex flex-wrap gap-1">
          {d.doc_type && d.doc_type !== "receipt" && <Badge>{documentTypeLabel[d.doc_type]}</Badge>}
          {unlinked ? (
            <Badge tone="warning" className="gap-1">
              <CircleAlert className="size-3" /> Not linked
            </Badge>
          ) : (
            <Badge className="gap-1">
              <Link2 className="size-3" /> {d.link_count === 1 ? "Linked" : `${d.link_count} linked`}
            </Badge>
          )}
        </span>
      </span>
    </button>
  );
}

export function ReceiptsPage() {
  const { workspace, canEdit } = useWs();
  const [params, setParams] = useSearchParams();
  const year = params.get("year") ?? "";
  const type = (params.get("type") ?? "") as DocumentType | "";
  const unlinked = params.get("unlinked") === "1";
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState<string | null>(params.get("open"));
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const upload = useUploadFiles();

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== search) set({ q: search || null });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const list = useDocuments({ year, type, unlinked, q: params.get("q") ?? "" });
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);
  const count = list.data?.pages[0]?.count ?? 0;
  const urls = useSignedUrls(rows.map((r) => r.cover_thumb_path));
  const filtered = !!(year || type || unlinked || params.get("q"));
  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: now - 2017 }, (_, i) => String(now - i));
  }, []);

  /** Each picked file becomes its own document (add pages from its detail). */
  async function handleFiles(files: File[]) {
    if (!canEdit || !files.length) return;
    setProgress({ done: 0, total: files.length });
    let lastId: string | null = null;
    let saved = 0;
    const errors: string[] = [];
    for (const [i, file] of files.entries()) {
      try {
        const r = await upload.mutateAsync({ files: [file] });
        if (r.documentId && r.uploaded) {
          lastId = r.documentId;
          saved++;
        }
        errors.push(...r.errors);
      } catch (err) {
        errors.push(`${file.name}: ${friendlyError(err)}`);
      }
      setProgress({ done: i + 1, total: files.length });
    }
    setProgress(null);
    if (saved) toast.success(saved === 1 ? "Receipt saved. Add its details." : `${saved} receipts saved`);
    for (const e of errors.slice(0, 3)) toast.error(e);
    if (saved === 1 && files.length === 1 && lastId) setOpen(lastId);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void handleFiles([...e.dataTransfer.files]);
  }

  return (
    <div
      onDragOver={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={canEdit ? onDrop : undefined}
      className="relative"
    >
      <PageHeader title="Receipts" description={list.isSuccess ? `${count} ${filtered ? "matching" : "documents"} · ${workspace.name}` : workspace.name} />

      {canEdit && (
        <Card className={cn("mb-4 p-4 sm:p-5", dragging && "border-brand ring-4 ring-brand/15")}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-semibold">Add a receipt or document</p>
              <p className="mt-0.5 text-sm text-muted">
                Photo or PDF, up to 20 MB each<span className="hidden lg:inline"> · or drop files here</span>.
              </p>
            </div>
            <FilePickButtons size="lg" onFiles={handleFiles} disabled={!!progress} />
          </div>
          {progress && (
            <div className="mt-4" role="status">
              <p className="mb-1.5 text-sm text-muted">
                Uploading {Math.min(progress.done + 1, progress.total)} of {progress.total}…
              </p>
              <div className="h-1.5 rounded-full bg-surface">
                <div className="h-1.5 rounded-full bg-brand transition-[width]" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
            </div>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
            <ShieldCheck className="mt-px size-3.5 shrink-0" />
            Stored privately. Only members of {workspace.name} can open these files, through links that expire after a few minutes. The original file is kept unchanged.
          </p>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search merchant or notes"
            aria-label="Search receipts"
            className="h-10 w-full rounded-xl border border-border-strong bg-card pl-9 pr-3 text-[15px] focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
          />
        </div>
        <Select size="sm" aria-label="Year" value={year} onChange={(e) => set({ year: e.target.value || null })}>
          <option value="">All years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Select>
        <Select size="sm" aria-label="Type" value={type} onChange={(e) => set({ type: e.target.value || null })}>
          <option value="">All types</option>
          {(Object.keys(documentTypeLabel) as DocumentType[]).map((t) => (
            <option key={t} value={t}>
              {documentTypeLabel[t]}
            </option>
          ))}
        </Select>
        <button
          type="button"
          aria-pressed={unlinked}
          onClick={() => set({ unlinked: unlinked ? null : "1" })}
          className={cn(
            "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium",
            unlinked ? "border-brand bg-brand-soft text-brand-ink" : "border-border-strong bg-card text-muted hover:text-fg",
          )}
        >
          <CircleAlert className="size-4" /> Not linked
        </button>
      </div>

      {list.isError ? (
        <ErrorState message={friendlyError(list.error)} onRetry={() => list.refetch()} />
      ) : list.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/6] rounded-card" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={filtered ? Search : ReceiptText}
            title={filtered ? "No matching documents" : "No receipts yet"}
            description={
              filtered
                ? "Try a different year, type or search."
                : "Snap a photo of a receipt or upload a PDF invoice. Link it to its transaction so you have the evidence at tax time."
            }
            action={
              filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch("");
                    setParams({}, { replace: true });
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5", list.isPlaceholderData && "opacity-60")}>
            {rows.map((d) => (
              <DocumentCard key={d.id} d={d} thumbUrl={d.cover_thumb_path ? urls.data?.get(d.cover_thumb_path) : undefined} onOpen={() => setOpen(d.id!)} />
            ))}
          </div>
          {list.hasNextPage && (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
                Load more
              </Button>
            </div>
          )}
        </>
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-brand/10 backdrop-blur-[1px] lg:pl-72">
          <div className="flex items-center gap-2 rounded-2xl bg-elevated px-5 py-3 font-medium shadow-pop">
            <Upload className="size-5 text-brand" /> Drop to upload
          </div>
        </div>
      )}

      <DocumentDialog
        id={open}
        onClose={() => {
          setOpen(null);
          if (params.get("open")) set({ open: null });
        }}
      />
    </div>
  );
}
