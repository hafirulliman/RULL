// Four demonstration receipts (clearly marked, fictional shops) for the receipts scene:
// a photo-style JPG to upload into the local demo app, and the bare paper as a PNG
// for the 3D shot. Nothing here is a real purchase.
const { chromium } = require("playwright");
const fs = require("fs");
const R = [ // totals and dates match transactions already in the local demo data
  { id: "fuel", shop: "STESEN MINYAK CONTOH", sub: "Fuel &amp; Convenience", date: "18/12/2026", time: "08:47", no: "SC-90412", rot: 2.2,
    items: [["RON95 39.81L @ 2.05", "81.60"], ["Air Mineral 1.5L", "2.60"], ["Roti Krim", "1.80"]], total: "86.00", iso: "2026-12-18", match: "Petrol RON95", amt: "86.00" },
  { id: "dinner", shop: "RESTORAN CONTOH", sub: "Masakan Panas &amp; Ikan Bakar", date: "14/12/2026", time: "20:16", no: "RC-3381", rot: -1.6,
    items: [["Ikan Bakar Siakap", "58.00"], ["Sotong Goreng Tepung", "28.00"], ["Kangkung Belacan", "14.00"], ["Nasi Putih x4", "10.00"], ["Air Limau x4", "18.00"], ["Teh Tarik x2", "7.00"], ["Cendol x4", "24.00"], ["Service 6%", "9.40"]], total: "168.40", iso: "2026-12-14", match: "Family dinner", amt: "168.40" },
  { id: "home", shop: "KEDAI RUMAH CONTOH", sub: "Household &amp; Kitchen", date: "16/12/2026", time: "15:32", no: "KR-22817", rot: 1.4,
    items: [["Periuk Nasi 1.8L", "129.00"], ["Set Pinggan 12pcs", "49.90"], ["Tuala Mandi x2", "29.80"], ["Penyangkut Baju", "12.40"]], total: "221.10", iso: "2026-12-16", match: "Home essentials", amt: "221.10" },
  { id: "breakfast", shop: "KEDAI MAKAN CONTOH", sub: "Sarapan Pagi", date: "02/12/2026", time: "07:52", no: "KM-0915", rot: -2.4,
    items: [["Nasi Lemak Ayam", "9.50"], ["Nasi Lemak Biasa", "4.00"], ["Teh Tarik x2", "5.00"]], total: "18.50", iso: "2026-12-02", match: "Nasi lemak & teh tarik", amt: "18.50" },
];
module.exports = R;
const css = fs.readFileSync(__dirname + "/receipt.html", "utf8").match(/<style>([\s\S]*?)<\/style>/)[1];
const page = (r, bare) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}
${bare ? "html,body{background:transparent!important;width:700px;height:auto}.r{position:relative;left:40px;top:30px;transform:none;margin-bottom:60px}.shade{display:none}" : ""}
.r{transform:rotate(${bare ? 0 : r.rot}deg)}</style></head><body><div class="r">
<h1>${r.shop}</h1><div class="c">${r.sub}</div><div class="c">Jalan Contoh, 47301 Petaling Jaya</div>
<hr><div class="row"><span>${r.date}</span><span>${r.time}</span></div><div class="row"><span>Receipt #${r.no}</span><span>Till 01</span></div><hr>
${r.items.map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("")}
<hr><div class="row t"><span>TOTAL</span><span>RM ${r.total}</span></div>
<div class="row"><span>DEBIT CARD</span><span>${r.total}</span></div>
<hr><div class="c">Terima kasih! Thank you!</div>
<div class="demo">DEMONSTRATION RECEIPT · NOT A REAL PURCHASE</div>
</div><div class="shade"></div></body></html>`;
if (require.main === module) (async () => {
  const b = await chromium.launch();
  for (const r of R) {
    const p = await b.newPage({ viewport: { width: 1200, height: 1600 } });
    await p.setContent(page(r, false));
    const box = await p.locator(".r").boundingBox();
    await p.screenshot({ path: `${__dirname}/receipts/${r.id}.jpg`, type: "jpeg", quality: 88,
      clip: { x: box.x - 70, y: box.y - 60, width: box.width + 140, height: Math.max(box.height + 120, (box.width + 140) * 1.25) } });
    const q = await b.newPage({ viewport: { width: 700, height: 1400 }, deviceScaleFactor: 1 });
    await q.setContent(page(r, true));
    await q.locator(".r").screenshot({ path: `${__dirname}/../assets/receipt-${r.id}.png`, omitBackground: true });
    await p.close(); await q.close();
  }
  await b.close();
})();
