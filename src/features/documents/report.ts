import { toast } from "sonner";

/** Toast the outcome of an upload: what was saved and what wasn't (and why). */
export function reportUpload(r: { uploaded: number; errors: string[] }, what = "file") {
  if (r.uploaded) toast.success(`Saved ${r.uploaded} ${what}${r.uploaded === 1 ? "" : "s"}`);
  for (const e of r.errors.slice(0, 3)) toast.error(e);
}
