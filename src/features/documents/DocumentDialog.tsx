import { Link2, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AmountInput } from "@/components/ui/AmountInput";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { CURRENCIES } from "@/lib/currency";
import { addDaysISO, formatDate } from "@/lib/dates";
import { financeError, friendlyError } from "@/lib/errors";
import { MAX_FILES_PER_DOCUMENT } from "@/lib/files";
import { amountToInput, parseAmountInput } from "@/lib/money";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";
import { useQuery } from "@tanstack/react-query";
import { useLookups } from "@/features/finance/lookups";
import { useTransactions, type Transaction } from "@/features/transactions/api";
import { TransactionRow } from "@/features/transactions/TransactionRow";
import { useTransactionSheet } from "@/features/transactions/TransactionSheet";
import {
  documentTypeLabel,
  useDeleteDocument,
  useDeleteFile,
  useDocument,
  useLinkDocument,
  useSaveDocument,
  useSignedUrls,
  useUploadFiles,
  type DocumentDetail,
  type DocumentFile,
  type DocumentType,
} from "./api";
import { DocThumb, FilePickButtons, FileViewer } from "./components";
import { reportUpload } from "./report";

function DetailsForm({ doc }: { doc: DocumentDetail }) {
  const { canEdit, workspace } = useWs();
  const save = useSaveDocument();
  const [type, setType] = useState<DocumentType>(doc.doc_type);
  const [title, setTitle] = useState(doc.title ?? "");
  const [date, setDate] = useState(doc.document_date);
  const [currency, setCurrency] = useState(doc.currency ?? workspace.base_currency);
  const [total, setTotal] = useState(doc.total != null ? amountToInput(doc.total, currency) : "");
  const [notes, setNotes] = useState(doc.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    let totalValue: string | null = null;
    if (total.trim()) {
      const p = parseAmountInput(total, currency, { allowZero: true });
      if (!p.ok) return setError(p.error);
      totalValue = p.value;
    }
    if (!date) return setError("Choose a date.");
    setError(null);
    try {
      await save.mutateAsync({
        id: doc.id,
        patch: {
          doc_type: type,
          title: title.trim() || null,
          document_date: date,
          total: totalValue as unknown as number | null,
          currency: totalValue ? currency : null,
          notes: notes.trim() || null,
        },
      });
      toast.success("Details saved");
    } catch (err) {
      setError(financeError(err));
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Select label="Type" value={type} onChange={(e) => setType(e.target.value as DocumentType)} disabled={!canEdit}>
          {(Object.keys(documentTypeLabel) as DocumentType[]).map((t) => (
            <option key={t} value={t}>
              {documentTypeLabel[t]}
            </option>
          ))}
        </Select>
        <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={!canEdit} />
      </div>
      <Field
        label={type === "receipt" || type === "invoice" || type === "bill" ? "Merchant" : "Title"}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={120}
        placeholder={type === "tax" ? "e.g. EA form 2026" : "e.g. Tesco, TNB, Shopee"}
        disabled={!canEdit}
      />
      <div className="grid grid-cols-[1fr_110px] gap-3">
        <AmountInput size="md" label="Total (optional)" value={total} onChange={setTotal} currency={currency} />
        <Select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={!canEdit}>
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}
            </option>
          ))}
        </Select>
      </div>
      <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Optional" disabled={!canEdit} />
      {error && (
        <p role="alert" className="rounded-xl bg-negative-soft px-3.5 py-2.5 text-sm text-negative">
          {error}
        </p>
      )}
      {canEdit && (
        <Button type="submit" variant="secondary" fullWidth loading={save.isPending}>
          Save details
        </Button>
      )}
    </form>
  );
}

/** Same amount within a week of the document date, not yet linked. */
function useSuggestions(doc: DocumentDetail | undefined) {
  const { wsId, key } = useWs();
  const linked = new Set(doc?.transaction_documents.map((l) => l.transaction_id));
  const q = useQuery({
    queryKey: key("documents", "suggest", doc?.id, doc?.total, doc?.document_date),
    enabled: !!doc && doc.total != null && Number(doc.total) > 0,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("transactions")
        .select("*")
        .eq("workspace_id", wsId!)
        .eq("amount", String(doc!.total) as unknown as number)
        .gte("date", addDaysISO(doc!.document_date, -7))
        .lte("date", addDaysISO(doc!.document_date, 7))
        .order("date", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data;
    },
  });
  return (q.data ?? []).filter((t) => !linked.has(t.id));
}

function LinkPicker({ open, onClose, onPick, exclude }: { open: boolean; onClose: () => void; onPick: (t: Transaction) => void; exclude: Set<string> }) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  const list = useTransactions({ search: debounced, sort: "date_desc" });
  const { accountMap, categoryMap } = useLookups();
  const rows = (list.data?.pages.flatMap((p) => p.rows) ?? []).filter((t) => !exclude.has(t.id)).slice(0, 30);
  return (
    <Dialog open={open} onClose={onClose} title="Link to a transaction" className="sm:max-w-lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search description or notes"
          aria-label="Search transactions"
          className="h-11 w-full rounded-xl border border-border-strong bg-card pl-9 pr-3 text-[15px] focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
        />
      </div>
      {list.isPending ? (
        <Skeleton className="h-40" />
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No transactions found.</p>
      ) : (
        <div className="-mx-2 max-h-[55dvh] overflow-y-auto">
          {rows.map((t) => (
            <TransactionRow key={t.id} t={t} accounts={accountMap} categories={categoryMap} showDate={t.date} onClick={() => onPick(t)} />
          ))}
        </div>
      )}
    </Dialog>
  );
}

function FileGrid({ doc, urls, onOpen }: { doc: DocumentDetail; urls?: Map<string, string>; onOpen: (f: DocumentFile) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {doc.document_files.map((f, i) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onOpen(f)}
          className="relative aspect-[3/4] overflow-hidden rounded-xl border border-border bg-surface focus-visible:ring-4 focus-visible:ring-brand/20"
          aria-label={`Open ${f.original_name}`}
        >
          <DocThumb thumbUrl={f.thumb_path ? urls?.get(f.thumb_path) : null} mime={f.mime_type} />
          {doc.document_files.length > 1 && (
            <span className="absolute bottom-1 right-1 rounded-md bg-black/55 px-1.5 text-[11px] font-medium text-white">{i + 1}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function DocumentDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { canEdit } = useWs();
  const q = useDocument(id);
  const doc = q.data;
  const { accountMap, categoryMap } = useLookups();
  const sheet = useTransactionSheet();
  const upload = useUploadFiles();
  const del = useDeleteDocument();
  const delFile = useDeleteFile();
  const link = useLinkDocument();
  const [viewing, setViewing] = useState<DocumentFile | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmFile, setConfirmFile] = useState<DocumentFile | null>(null);
  const suggestions = useSuggestions(doc);

  const paths = useMemo(() => (doc?.document_files ?? []).flatMap((f) => [f.thumb_path, f.storage_path]), [doc]);
  const urls = useSignedUrls(paths);
  const linkedIds = new Set(doc?.transaction_documents.map((l) => l.transaction_id));

  async function setLink(t: Pick<Transaction, "id">, on: boolean) {
    if (!doc) return;
    try {
      await link.mutateAsync({ documentId: doc.id, transactionId: t.id, link: on });
      toast.success(on ? "Linked to transaction" : "Unlinked");
    } catch (err) {
      toast.error(financeError(err));
    }
  }

  const title = doc ? doc.title || documentTypeLabel[doc.doc_type] : "Receipt";

  return (
    <>
      <Dialog open={!!id} onClose={onClose} title={title} description={doc ? formatDate(doc.document_date) : undefined} className="sm:max-w-2xl">
        {q.isError ? (
          <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
        ) : !doc ? (
          <div className="space-y-3">
            <Skeleton className="h-32" />
            <Skeleton className="h-48" />
          </div>
        ) : (
          <div className="space-y-6">
            <section className="space-y-3">
              <FileGrid doc={doc} urls={urls.data} onOpen={setViewing} />
              {canEdit && doc.document_files.length < MAX_FILES_PER_DOCUMENT && (
                <FilePickButtons
                  size="sm"
                  photoLabel="Add photo"
                  uploadLabel="Add file"
                  disabled={upload.isPending}
                  onFiles={async (files) => {
                    try {
                      reportUpload(await upload.mutateAsync({ files, documentId: doc.id }), "page");
                    } catch (err) {
                      toast.error(friendlyError(err));
                    }
                  }}
                />
              )}
              {upload.isPending && <p className="text-sm text-muted">Uploading…</p>}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-semibold">Linked transactions</h3>
              {doc.transaction_documents.length === 0 ? (
                <p className="text-sm text-muted">Not linked yet. Link it to the payment it belongs to, or create the transaction from it.</p>
              ) : (
                <div className="-mx-2">
                  {doc.transaction_documents.map(
                    (l) =>
                      l.transactions && (
                        <div key={l.transaction_id} className="flex items-center">
                          <div className="min-w-0 flex-1">
                            <TransactionRow t={l.transactions} accounts={accountMap} categories={categoryMap} showDate={l.transactions.date} />
                          </div>
                          {canEdit && (
                            <Button variant="ghost" size="icon" aria-label="Unlink" onClick={() => setLink({ id: l.transaction_id }, false)}>
                              <X className="size-4" />
                            </Button>
                          )}
                        </div>
                      ),
                  )}
                </div>
              )}
              {canEdit && suggestions.length > 0 && (
                <div className="mt-3 rounded-2xl bg-surface p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-[13px] font-medium text-muted">
                    <Sparkles className="size-3.5" /> Same amount within a week
                  </p>
                  {suggestions.map((t) => (
                    <div key={t.id} className="flex items-center">
                      <div className="min-w-0 flex-1">
                        <TransactionRow t={t} accounts={accountMap} categories={categoryMap} showDate={t.date} />
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => setLink(t, true)}>
                        Link
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {canEdit && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" leftIcon={<Link2 className="size-4" />} onClick={() => setPicking(true)}>
                    Link existing
                  </Button>
                  {doc.transaction_documents.length === 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={<Plus className="size-4" />}
                    onClick={() => {
                      sheet.openNew({
                        type: "expense",
                        amount: doc.total != null && Number(doc.total) > 0 ? String(doc.total) : undefined,
                        date: doc.document_date,
                        description: doc.title ?? undefined,
                        documentIds: [doc.id],
                      });
                    }}
                  >
                    Create transaction
                  </Button>
                  )}
                </div>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-semibold">Details</h3>
              <DetailsForm key={doc.updated_at} doc={doc} />
            </section>

            {canEdit && (
              <Button variant="ghost" className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
                Delete document
              </Button>
            )}
          </div>
        )}
      </Dialog>

      <FileViewer
        file={viewing}
        url={viewing ? urls.data?.get(viewing.storage_path) : undefined}
        onClose={() => setViewing(null)}
        actions={
          canEdit && viewing && (doc?.document_files.length ?? 0) > 1 ? (
            <Button variant="ghost" className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmFile(viewing)}>
              Remove this file
            </Button>
          ) : null
        }
      />
      <LinkPicker
        open={picking}
        onClose={() => setPicking(false)}
        exclude={linkedIds}
        onPick={async (t) => {
          setPicking(false);
          await setLink(t, true);
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this document?"
        description="Its files are permanently deleted. Linked transactions are kept. This can't be undone."
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!doc) return;
          try {
            await del.mutateAsync(doc.id);
            toast.success("Document deleted");
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            toast.error(friendlyError(err));
          }
        }}
      />
      <ConfirmDialog
        open={!!confirmFile}
        title="Remove this file?"
        description="The original file is permanently deleted. This can't be undone."
        confirmLabel="Remove"
        destructive
        loading={delFile.isPending}
        onClose={() => setConfirmFile(null)}
        onConfirm={async () => {
          if (!confirmFile) return;
          try {
            await delFile.mutateAsync(confirmFile);
            toast.success("File removed");
            setConfirmFile(null);
            setViewing(null);
          } catch (err) {
            toast.error(friendlyError(err));
          }
        }}
      />
    </>
  );
}
