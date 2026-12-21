import { cn } from "@/lib/cn";

/** Official LUMA app icon (from brand/source/luma-app-icon.jpg). */
export function LumaIcon({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/brand/luma-icon-256.png"
      srcSet="/brand/luma-icon-96.webp 96w, /brand/luma-icon-192.webp 192w, /brand/luma-icon-256.png 256w"
      sizes={`${size}px`}
      alt="LUMA"
      width={size}
      height={size}
      className={cn("shrink-0 rounded-[22%] ring-1 ring-black/5 dark:ring-white/10", className)}
      draggable={false}
    />
  );
}

/** Official LUMA wordmark (transparent export of brand/source/luma-wordmark.jpg). */
export function LumaWordmark({ height = 20, className }: { height?: number; className?: string }) {
  // Source export ratio is 755 x 203.
  return (
    <img
      src="/brand/luma-wordmark.png"
      srcSet="/brand/luma-wordmark-240.webp 240w, /brand/luma-wordmark-480.webp 480w, /brand/luma-wordmark.png 755w"
      sizes={`${Math.round((height * 755) / 203)}px`}
      alt="LUMA"
      height={height}
      width={Math.round((height * 755) / 203)}
      className={cn("shrink-0 select-none", className)}
      draggable={false}
    />
  );
}

export function LumaLockup({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LumaIcon size={32} />
      <LumaWordmark height={17} />
    </div>
  );
}
