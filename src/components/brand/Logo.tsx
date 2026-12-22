import { cn } from "@/lib/cn";

// Generated from brand/source/rull-brand-sheet.png by scripts/generate-brand-assets.py.
const WORDMARK_RATIO = 607 / 144;

/** RULL app icon: the logo mark on its white tile (as on the brand sheet). */
export function RullIcon({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/brand/rull-icon-256.png"
      srcSet="/brand/rull-icon-96.webp 96w, /brand/rull-icon-192.webp 192w, /brand/rull-icon-256.png 256w"
      sizes={`${size}px`}
      alt="RULL"
      width={size}
      height={size}
      className={cn("shrink-0 rounded-[22%] ring-1 ring-black/5 dark:ring-white/10", className)}
      draggable={false}
    />
  );
}

/**
 * RULL horizontal logo (mark + name). In dark mode the dark-grey letters are
 * shown light so they stay readable; the orange mark is unchanged.
 */
export function RullLogo({ height = 24, className }: { height?: number; className?: string }) {
  const width = Math.round(height * WORDMARK_RATIO);
  const common = { height, width, draggable: false, sizes: `${width}px` } as const;
  return (
    <span className={cn("inline-flex shrink-0 select-none", className)}>
      <img
        {...common}
        src="/brand/rull-wordmark.png"
        srcSet="/brand/rull-wordmark-240.webp 240w, /brand/rull-wordmark-480.webp 480w, /brand/rull-wordmark.png 607w"
        alt="RULL"
        className="dark:hidden"
      />
      <img
        {...common}
        src="/brand/rull-wordmark-dark.png"
        srcSet="/brand/rull-wordmark-dark-240.webp 240w, /brand/rull-wordmark-dark-480.webp 480w, /brand/rull-wordmark-dark.png 607w"
        alt="RULL"
        className="hidden dark:block"
      />
    </span>
  );
}
