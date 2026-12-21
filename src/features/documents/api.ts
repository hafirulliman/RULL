import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import type { Enums, Tables } from "@/lib/database.types";
import { checkFile, extensionFor, isImage, makePreview, MAX_FILES_PER_DOCUMENT, sha256Hex } from "@/lib/files";
import { getSupabase } from "@/lib/supabase";
import { today } from "@/lib/dates";
import { useWs } from "@/lib/wsQuery";

export const BUCKET = "receipts";
export type DocumentType = Enums<"document_type">;
export type DocumentRow = Tables<"documents">;
export type DocumentFile = Tables<"document_files">;
export type DocumentListRow = Tables<"document_list">;

export const documentTypeLabel: Record<DocumentType, string> = {
  receipt: "Receipt",
  invoice: "Invoice",
  bill: "Bill",
  statement: "Statement",
  tax: "Tax document",
  other: "Other",
};

export interface DocumentFilters {
  year?: string;
  type?: DocumentType | "";
  unlinked?: boolean;
  q?: string;
}

const PAGE = 30;

export function useDocuments(f: DocumentFilters) {
  const { wsId, key } = useWs();
  return useInfiniteQuery({
    queryKey: key("documents", "list", f),
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase().from("document_list").select("*", { count: "exact" }).eq("workspace_id", wsId!);
      if (f.year) q = q.gte("document_date", `${f.year}-01-01`).lte("document_date", `${f.year}-12-31`);
      if (f.type) q = q.eq("doc_type", f.type);
      if (f.unlinked) q = q.eq("link_count", 0);
      const term = f.q?.trim().replace(/[%,()*\\]/g, " ").trim();
      if (term) q = q.or(`title.ilike.*${term}*,notes.ilike.*${term}*`);
      const { data, error, count } = await q
        .order("document_date", { ascending: false })
        .order("created_at", { ascending: false })
        .range(pageParam, pageParam + PAGE - 1);
      if (error) throw error;
      return { rows: data, count: count ?? 0, next: pageParam + PAGE };
    },
    getNextPageParam: (last) => (last.next < last.count ? last.next : undefined),
  });
}

export type DocumentDetail = DocumentRow & {
  document_files: DocumentFile[];
  transaction_documents: { transaction_id: string; transactions: Tables<"transactions"> | null }[];
};

export function useDocument(id: string | null) {
  const { key } = useWs();
  return useQuery({
    queryKey: key("documents", "detail", id),
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("documents")
        .select("*, document_files(*), transaction_documents(transaction_id, transactions(*))")
        .eq("id", id!)
        .order("created_at", { referencedTable: "document_files" })
        .single();
      if (error) throw error;
      return data as unknown as DocumentDetail;
    },
  });
}

/** Documents attached to one transaction (for the transaction form). */
export function useTransactionDocuments(transactionId: string | undefined) {
  const { key } = useWs();
  return useQuery({
    queryKey: key("documents", "for-transaction", transactionId),
    enabled: !!transactionId,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("transaction_documents")
        .select("document_id, document_list(*)")
        .eq("transaction_id", transactionId!);
      if (error) throw error;
      return (data ?? []).map((r) => r.document_list).filter((d): d is DocumentListRow => !!d);
    },
  });
}

/**
 * Short-lived signed URLs (10 minutes) for private files. Cached a little
 * under their lifetime so an open page never shows an expired link.
 */
export function useSignedUrls(paths: (string | null | undefined)[]) {
  const { key } = useWs();
  const list = [...new Set(paths.filter((p): p is string => !!p))].sort();
  return useQuery({
    queryKey: key("signed-urls", list),
    enabled: list.length > 0,
    staleTime: 8 * 60_000,
    gcTime: 9 * 60_000,
    queryFn: async () => {
      const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrls(list, 600);
      if (error) throw error;
      return new Map<string, string>((data ?? []).flatMap((d) => (d.signedUrl && d.path ? [[d.path, d.signedUrl] as const] : [])));
    },
  });
}

export async function signedDownloadUrl(path: string, filename: string): Promise<string> {
  const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrl(path, 120, { download: filename });
  if (error) throw error;
  return data.signedUrl;
}

export async function signedViewUrl(path: string): Promise<string> {
  const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

export interface UploadInput {
  files: File[];
  /** Add pages to this document; otherwise a new document is created. */
  documentId?: string;
  newDocument?: Partial<Pick<DocumentRow, "doc_type" | "title" | "document_date" | "total" | "currency" | "notes">>;
  /** Attach the (new or existing duplicate) document to this transaction. */
  linkTransactionId?: string;
  onProgress?: (done: number, total: number) => void;
}

export interface UploadResult {
  documentId: string | null;
  uploaded: number;
  /** Documents that already hold an identical file (nothing re-uploaded). */
  duplicateOf: string[];
  errors: string[];
}

export function useUploadFiles() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async (input: UploadInput): Promise<UploadResult> => {
      const sb = getSupabase();
      const errors: string[] = [];
      const duplicateOf: string[] = [];

      // 1. Check every file before touching the server.
      const checked: { file: File; mime: keyof typeof extensionFor; sha: string }[] = [];
      for (const file of input.files) {
        const c = await checkFile(file);
        if (!c.ok) errors.push(c.error);
        else checked.push({ file, mime: c.mime, sha: await sha256Hex(file) });
      }

      // 2. Skip files already stored in this workspace (same SHA-256).
      if (checked.length) {
        const { data: existing, error } = await sb
          .from("document_files")
          .select("sha256, document_id")
          .eq("workspace_id", wsId!)
          .in("sha256", checked.map((c) => c.sha));
        if (error) throw error;
        const seen = new Map((existing ?? []).map((e) => [e.sha256, e.document_id]));
        const fresh = checked.filter((c) => {
          const dup = seen.get(c.sha);
          if (!dup) return true;
          if (dup !== input.documentId) {
            duplicateOf.push(dup);
            errors.push(`${c.file.name} is already in Receipts.`);
          } else {
            errors.push(`${c.file.name} is already attached here.`);
          }
          return false;
        });
        checked.splice(0, checked.length, ...fresh);
      }

      // 3. The document the files belong to.
      let documentId = input.documentId ?? null;
      let docDate = input.newDocument?.document_date ?? today();
      let createdDoc = false;
      if (documentId) {
        const { data, error } = await sb.from("documents").select("document_date").eq("id", documentId).single();
        if (error) throw error;
        docDate = data.document_date;
        const { count } = await sb.from("document_files").select("id", { count: "exact", head: true }).eq("document_id", documentId);
        const room = MAX_FILES_PER_DOCUMENT - (count ?? 0);
        if (checked.length > room) {
          errors.push(`A document can hold ${MAX_FILES_PER_DOCUMENT} files; ${checked.length - Math.max(room, 0)} not added.`);
          checked.splice(Math.max(room, 0));
        }
      } else if (checked.length) {
        const { data, error } = await sb
          .from("documents")
          .insert({ workspace_id: wsId!, doc_type: "receipt", document_date: docDate, ...input.newDocument })
          .select("id")
          .single();
        if (error) throw error;
        documentId = data.id;
        createdDoc = true;
      }

      // 4. Upload originals (untouched) + previews, then register each file.
      let uploaded = 0;
      const year = docDate.slice(0, 4);
      for (const { file, mime, sha } of checked.slice(0, MAX_FILES_PER_DOCUMENT)) {
        const fileId = crypto.randomUUID();
        const base = `${wsId}/${year}/${documentId}/${fileId}`;
        const path = `${base}.${extensionFor[mime]}`;
        const placed: string[] = [];
        try {
          const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false, cacheControl: "3600" });
          if (up.error) throw up.error;
          placed.push(path);

          let thumbPath: string | null = null;
          let dims: { width: number | null; height: number | null } = { width: null, height: null };
          if (isImage(mime)) {
            const preview = await makePreview(file);
            if (preview) {
              dims = { width: preview.width, height: preview.height };
              const t = await sb.storage
                .from(BUCKET)
                .upload(`${base}.thumb.jpg`, preview.blob, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
              if (!t.error) {
                thumbPath = `${base}.thumb.jpg`;
                placed.push(thumbPath);
              }
            }
          }

          const row = await sb.from("document_files").insert({
            workspace_id: wsId!,
            document_id: documentId!,
            storage_path: path,
            thumb_path: thumbPath,
            original_name: (file.name || `photo.${extensionFor[mime]}`).slice(0, 255),
            mime_type: mime,
            size_bytes: file.size,
            sha256: sha,
            ...dims,
          });
          if (row.error) throw row.error;
          uploaded++;
        } catch (e) {
          // Nothing refers to these objects, so they can be removed again.
          if (placed.length) await sb.storage.from(BUCKET).remove(placed);
          errors.push(`${file.name}: ${e instanceof Error ? e.message : "upload failed"}`);
        }
        input.onProgress?.(uploaded, checked.length);
      }

      if (createdDoc && uploaded === 0 && documentId) {
        await sb.from("documents").delete().eq("id", documentId);
        documentId = null;
      }

      // 5. Attach to a transaction if asked (new document, or the existing duplicate).
      if (input.linkTransactionId) {
        const ids = [...new Set([...(documentId ? [documentId] : []), ...duplicateOf])];
        for (const id of ids) {
          const { error } = await sb
            .from("transaction_documents")
            .upsert({ transaction_id: input.linkTransactionId, document_id: id, workspace_id: wsId! }, { ignoreDuplicates: true });
          if (error) throw error;
        }
      }
      return { documentId, uploaded, duplicateOf: [...new Set(duplicateOf)], errors };
    },
    onSettled: invalidate,
  });
}

export function useSaveDocument() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Pick<DocumentRow, "doc_type" | "title" | "document_date" | "total" | "currency" | "notes">;
    }) => {
      const { error } = await getSupabase().from("documents").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

async function removeObjects(paths: (string | null)[]) {
  const list = paths.filter((p): p is string => !!p);
  if (!list.length) return;
  // Best effort: if this fails the files are unreachable (no row refers to
  // them) and only take up space.
  await getSupabase().storage.from(BUCKET).remove(list);
}

export function useDeleteDocument() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = getSupabase();
      const { data: files, error: fErr } = await sb.from("document_files").select("storage_path, thumb_path").eq("document_id", id);
      if (fErr) throw fErr;
      const { data, error } = await sb.from("documents").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("You don't have permission to delete this document.");
      await removeObjects((files ?? []).flatMap((f) => [f.storage_path, f.thumb_path]));
    },
    onSuccess: invalidate,
  });
}

export function useDeleteFile() {
  const { invalidate } = useWs();
  return useMutation({
    mutationFn: async (file: DocumentFile) => {
      const { data, error } = await getSupabase().from("document_files").delete().eq("id", file.id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("You don't have permission to remove this file.");
      await removeObjects([file.storage_path, file.thumb_path]);
    },
    onSuccess: invalidate,
  });
}

export function useLinkDocument() {
  const { wsId, invalidate } = useWs();
  return useMutation({
    mutationFn: async ({ documentId, transactionId, link }: { documentId: string; transactionId: string; link: boolean }) => {
      const sb = getSupabase();
      const { error } = link
        ? await sb
            .from("transaction_documents")
            .upsert({ document_id: documentId, transaction_id: transactionId, workspace_id: wsId! }, { ignoreDuplicates: true })
        : await sb.from("transaction_documents").delete().eq("document_id", documentId).eq("transaction_id", transactionId);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
