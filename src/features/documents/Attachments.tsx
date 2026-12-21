import { FileText, Paperclip, X } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/files";
import { friendlyError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";
import { useWs } from "@/lib/wsQuery";
import { documentTypeLabel, useLinkDocument, useSignedUrls, useTransactionDocuments, type DocumentListRow } from "./api";
import { DocThumb, FilePickButtons } from "./components";
import { DocumentDialog } from "./DocumentDialog";

function useDocumentsById(ids: string[]) {
  const { key } = useWs();
  return useQuery({
    queryKey: key("documents", "by-id", ids),
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("document_list").select("*").in("id", ids);
      if (error) throw error;
      return data;
    },
  });
}

function DocChip({ d, url, onOpen, onRemove, removeLabel }: { d: DocumentListRow; url?: string; onOpen: () => void; onRemove?: () => void; removeLabel: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-1.5 pr-1">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
        <span className="size-11 shrink-0 overflow-hidden rounded-lg">
          <DocThumb thumbUrl={url} mime={d.cover_mime} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{d.title || documentTypeLabel[d.doc_type ?? "receipt"]}</span>
          <span className="block text-xs text-muted">
            {d.file_count} file{d.file_count === 1 ? "" : "s"}
          </span>
        </span>
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={removeLabel} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

/**
 * Receipts on the transaction form. Linked documents show straight away;
 * newly picked files are uploaded when the transaction is saved.
 */
export function Attachments({
  transactionId,
  preLinkedIds,
  pending,
  onPendingChange,
  canEdit,
}: {
  transactionId?: string;
  preLinkedIds: string[];
  pending: File[];
  onPendingChange: (files: File[]) => void;
  canEdit: boolean;
}) {
  const linked = useTransactionDocuments(transactionId);
  const pre = useDocumentsById(preLinkedIds);
  const link = useLinkDocument();
  const [open, setOpen] = useState<string | null>(null);
  const docs = [...(linked.data ?? []), ...(pre.data ?? []).filter((p) => !(linked.data ?? []).some((l) => l.id === p.id))];
  const urls = useSignedUrls(docs.map((d) => d.cover_thumb_path));

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <Paperclip className="size-4 text-muted" /> Receipts
      </legend>
      {docs.map((d) => (
        <DocChip
          key={d.id}
          d={d}
          url={d.cover_thumb_path ? urls.data?.get(d.cover_thumb_path) : undefined}
          onOpen={() => setOpen(d.id!)}
          removeLabel="Unlink receipt"
          onRemove={
            canEdit && transactionId && (linked.data ?? []).some((l) => l.id === d.id)
              ? async () => {
                  try {
                    await link.mutateAsync({ documentId: d.id!, transactionId, link: false });
                    toast.success("Receipt unlinked (it stays in Receipts)");
                  } catch (err) {
                    toast.error(friendlyError(err));
                  }
                }
              : undefined
          }
        />
      ))}
      {pending.map((f, i) => (
        <div key={`${f.name}-${i}`} className="flex items-center gap-2.5 rounded-xl border border-dashed border-border-strong p-1.5 pr-1">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface text-subtle">
            <FileText className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{f.name || "Photo"}</span>
            <span className="block text-xs text-muted">{formatBytes(f.size)} · saved with the transaction</span>
          </span>
          <button
            type="button"
            onClick={() => onPendingChange(pending.filter((_, j) => j !== i))}
            aria-label={`Remove ${f.name}`}
            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
      {canEdit && (
        <FilePickButtons
          size="sm"
          photoLabel="Photo"
          uploadLabel="File"
          className={cn(docs.length + pending.length > 0 && "pt-1")}
          onFiles={(files) => onPendingChange([...pending, ...files].slice(0, 20))}
        />
      )}
      <DocumentDialog id={open} onClose={() => setOpen(null)} />
    </fieldset>
  );
}
