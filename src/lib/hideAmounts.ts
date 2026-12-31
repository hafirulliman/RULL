import { useCallback, useSyncExternalStore } from "react";

/**
 * "Hide amounts" on the dashboard (the eye button), for showing the app to
 * someone without showing your money. Kept on this device only, so it stays
 * hidden after the app is closed. It only changes what is drawn on screen.
 */
const KEY = "rull.hideAmounts";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** What a hidden amount looks like. */
export const HIDDEN_AMOUNT = "RM ••••";

export function useHideAmounts(): [boolean, (next: boolean) => void] {
  const hidden = useSyncExternalStore(subscribe, read, () => false);
  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.setItem(KEY, "1");
      else localStorage.removeItem(KEY);
    } catch {
      /* private mode: still hide for this session below */
    }
    listeners.forEach((fn) => fn());
  }, []);
  return [hidden, set];
}
