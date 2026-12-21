/**
 * Imported first by main.tsx. Zod can compile validators with `new Function`
 * when the page allows it; LUMA's Content-Security-Policy forbids eval, so tell
 * Zod not to try (otherwise the browser logs a CSP violation on first use).
 */
import { z } from "zod";

z.config({ jitless: true });
