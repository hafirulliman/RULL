// Static server for the composition stage (commercial/ only). Not part of the app.
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
function start(port = 4190) {
  return new Promise((res) => {
    const s = http.createServer((q, r) => {
      const f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
      r.setHeader("Content-Type", types[path.extname(f)] || "application/octet-stream");
      fs.createReadStream(f).pipe(r);
    }).listen(port, () => res(s));
  });
}
module.exports = { start };
if (require.main === module) start().then(() => console.log("http://localhost:4190/src/stage.html"));
