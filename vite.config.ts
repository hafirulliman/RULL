import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // Export libraries are loaded on demand; pre-bundle them so the dev server
  // doesn't reload the page the first time someone exports.
  optimizeDeps: { include: ["jspdf", "jspdf-autotable", "write-excel-file/universal-single-thread"] },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        id: "/",
        name: "RULL Finance",
        short_name: "RULL",
        description: "Personal and business finance, receipts and Malaysian tax records.",
        lang: "en-MY",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#FFFFFF",
        theme_color: "#FFFFFF",
        categories: ["finance", "productivity"],
        icons: [
          { src: "/icons/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Cache the app shell only. Financial data is never cached by the
        // service worker: API calls always go to the network.
        globPatterns: ["**/*.{js,css,html,ico,png,webp,svg,woff2}"],
        // Only precache Latin font subsets; others load on demand if ever needed.
        globIgnores: ["**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2", "splash/**"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/auth\//, /^\/rest\//, /^\/storage\//],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Long-lived vendor chunks: app updates don't invalidate them.
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            { name: "supabase", test: /node_modules[\\/]@supabase[\\/]/ },
            // Charts load on demand (dashboard/reports), not on first paint.
            { name: "charts", test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor|es-toolkit|decimal\.js-light|immer|reselect|@reduxjs|redux[^\\/]*|react-redux|use-sync-external-store|eventemitter3|tiny-invariant)[\\/]/ },
            // Export libraries (PDF/Excel) and their dependencies are left out of
            // "vendor" so they download only when someone exports a report.
            { name: "vendor", test: /node_modules[\\/](?!(jspdf|jspdf-autotable|write-excel-file|fflate|fast-png|iobuffer|pako|canvg|html2canvas|dompurify|core-js|raf|rgbcolor|stackblur-canvas|svg-pathdata|performance-now|css-line-break|text-segmentation|base64-arraybuffer|utrie|@babel)[\\/])/ },
          ],
        },
      },
    },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
});
