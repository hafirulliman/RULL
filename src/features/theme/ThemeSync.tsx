import { useEffect, useRef } from "react";
import { usePreferences } from "@/features/account/api";
import { useTheme } from "./ThemeProvider";

/** Applies the theme saved in the user's account once, after sign-in. */
export function ThemeSync() {
  const prefs = usePreferences();
  const { setTheme } = useTheme();
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current || !prefs.data) return;
    applied.current = true;
    setTheme(prefs.data.theme);
  }, [prefs.data, setTheme]);

  return null;
}
