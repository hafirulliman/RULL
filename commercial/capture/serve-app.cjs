// Serves the production build (dist/) locally for capture, with the real vercel.json headers (CSP widened only for the LOCAL Supabase).
const http = require("http"), fs = require("fs"), path = require("path"), zlib = require("zlib");
const root = path.join(__dirname, "../../dist");
const v = JSON.parse(fs.readFileSync(path.join(__dirname, "../../vercel.json")));
const hdrs = v.headers[0].headers.map((h) => [h.key, h.key === "Content-Security-Policy" ? h.value.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:54321").replace("img-src 'self' data: blob:", "img-src 'self' data: blob: http://127.0.0.1:54321") : h.value]);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".svg": "image/svg+xml", ".webp": "image/webp" };
http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, "index.html");
  hdrs.forEach(([k, val]) => r.setHeader(k, val));
  const ext = path.extname(f);
  r.setHeader("Content-Type", types[ext] || "application/octet-stream");
  if (f.includes("/assets/")) r.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  if ([".js", ".css", ".html", ".webmanifest", ".svg"].includes(ext) && /br/.test(q.headers["accept-encoding"] || "")) {
    r.setHeader("Content-Encoding", "br");
    fs.createReadStream(f).pipe(zlib.createBrotliCompress()).pipe(r);
  } else fs.createReadStream(f).pipe(r);
}).listen(Number(process.env.PORT || 4181));
