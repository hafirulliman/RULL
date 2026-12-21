import { Camera, Download, ExternalLink, FileText, ImageIcon, Upload } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/cn";
import { ACCEPT, formatBytes, isImage } from "@/lib/files";
import type { DocumentFile } from "./api";

/**
 * "Take photo" opens the rear camera on iPhone (and the file picker on a
 * computer); "Upload" picks photos or PDFs, several at once.
 */
export function FilePickButtons({
  onFiles,
  disabled,
  size = "md",
  multiple = true,
  uploadLabel = "Upload",
  photoLabel = "Take photo",
  className,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  multiple?: boolean;
  uploadLabel?: string;
  photoLabel?: string;
  className?: string;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length) onFiles(files);
  };
  return (
    <div className={cn("flex gap-2", className)}>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={take} />
      <input
        ref={picker}
        type="file"
        accept={ACCEPT}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={take}
        data-testid="file-input"
      />
      <Button size={size} disabled={disabled} leftIcon={<Camera className="size-4" />} onClick={() => camera.current?.click()} className="flex-1 sm:flex-none">
        {photoLabel}
      </Button>
      <Button
        size={size}
        variant="secondary"
        disabled={disabled}
        leftIcon={<Upload className="size-4" />}
        onClick={() => picker.current?.click()}
        className="flex-1 sm:flex-none"
      >
        {uploadLabel}
      </Button>
    </div>
  );
}

/** Preview tile: the small JPEG preview when there is one, else an icon. */
export function DocThumb({
  thumbUrl,
  mime,
  className,
  alt = "",
}: {
  thumbUrl?: string | null;
  mime?: string | null;
  className?: string;
  alt?: string;
}) {
  if (thumbUrl) {
    return <img src={thumbUrl} alt={alt} loading="lazy" decoding="async" className={cn("size-full object-cover", className)} />;
  }
  const Icon = mime === "application/pdf" ? FileText : ImageIcon;
  return (
    <span className={cn("grid size-full place-items-center bg-surface text-subtle", className)}>
      <span className="flex flex-col items-center gap-1">
        <Icon className="size-7" strokeWidth={1.6} />
        {mime === "application/pdf" && <span className="text-[11px] font-semibold tracking-wide">PDF</span>}
      </span>
    </span>
  );
}

export function downloadHref(signedUrl: string, filename: string): string {
  return `${signedUrl}${signedUrl.includes("?") ? "&" : "?"}download=${encodeURIComponent(filename)}`;
}

/** Full view of one file: the original image, or open/download for PDFs. */
export function FileViewer({
  file,
  url,
  onClose,
  actions,
}: {
  file: DocumentFile | null;
  url?: string;
  onClose: () => void;
  actions?: ReactNode;
}) {
  return (
    <Dialog open={!!file} onClose={onClose} title={file?.original_name ?? "File"} className="sm:max-w-3xl">
      {file && (
        <div className="space-y-4">
          {isImage(file.mime_type) && url ? (
            <div className="overflow-hidden rounded-2xl bg-surface">
              {file.mime_type === "image/heic" || file.mime_type === "image/heif" ? (
                <p className="p-6 text-center text-sm text-muted">
                  HEIC photos can be previewed in Safari. Use Open or Download to view the original.
                </p>
              ) : null}
              <img
                src={url}
                alt={file.original_name}
                className="mx-auto max-h-[65dvh] w-auto object-contain"
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
            </div>
          ) : (
            <div className="grid place-items-center rounded-2xl bg-surface py-10 text-muted">
              <FileText className="size-10" strokeWidth={1.5} />
              <p className="mt-2 text-sm">PDF document · {formatBytes(file.size_bytes)}</p>
            </div>
          )}
          <p className="text-xs text-muted">
            Original kept unchanged · {formatBytes(file.size_bytes)} · {file.mime_type}
          </p>
          <div className="flex flex-wrap gap-2">
            {url && (
              <>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <Button variant="secondary" leftIcon={<ExternalLink className="size-4" />}>
                    Open
                  </Button>
                </a>
                <a href={downloadHref(url, file.original_name)} rel="noopener noreferrer">
                  <Button variant="secondary" leftIcon={<Download className="size-4" />}>
                    Download original
                  </Button>
                </a>
              </>
            )}
            {actions}
          </div>
        </div>
      )}
    </Dialog>
  );
}
