import { WifiOff } from "lucide-react";
import { cn } from "@/lib/cn";
import { useOnline } from "@/lib/useOnline";

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn("animate-spin", className ?? "size-5")} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function FullScreenLoader({ label = "Loading" }: { label?: string }) {
  const online = useOnline();
  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-6" role="status" aria-label={online ? label : undefined}>
      <div className="flex flex-col items-center text-center">
        <img
          src="/brand/luma-icon-192.webp"
          alt=""
          width={72}
          height={72}
          className={cn("rounded-[22%] shadow-pop", online && "motion-safe:animate-pulse")}
        />
        {!online && (
          <div className="mt-6 max-w-xs">
            <p className="flex items-center justify-center gap-2 text-[15px] font-semibold">
              <WifiOff className="size-[18px] text-muted" aria-hidden />
              You're offline
            </p>
            <p className="mt-1 text-sm text-muted">LUMA needs a connection to load your data. It will continue by itself when you're back online.</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Thin notice shown inside the app while the connection is down. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 flex items-center justify-center gap-2 border-t border-warning/20 bg-warning-soft px-4 py-2 text-[13px] font-medium text-warning lg:bottom-0 lg:left-72">
      <WifiOff className="size-4" aria-hidden />
      You're offline. Nothing can be loaded or saved until you reconnect.
    </div>
  );
}
