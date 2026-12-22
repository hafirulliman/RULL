# RULL commercial · asset report

## Brand assets (official, reused unchanged)

| Asset | Source in the repo | Used for |
| --- | --- | --- |
| Wordmark, dark-mode version (orange mark + light "RULL" letters), 607 × 144 | `public/brand/rull-wordmark-dark.png` → `assets/rull-wordmark-dark.png` | Logo reveal (00:10) and closing (00:53) |
| Logo mark, transparent, 414 × 378 | `brand/rull-mark.png` → `assets/rull-mark.png` | Kept with the source (not on screen; the wordmark already contains the mark) |
| Light wordmark, PWA icon | `public/brand/rull-wordmark.png`, `public/icons/pwa-512.png` → `assets/` | Reference copies |
| Brand words *Revenue · Utility · Liquidity · Legacy* | `brand/source/rull-brand-sheet.png` | On-screen typography |

All of these were generated from the supplied brand sheet by `scripts/generate-brand-assets.py`, which only crops the artwork and removes the background. The commercial copies these files as-is: it doesn't recolour, redraw or distort them.

* **Sizing:** the wordmark is shown at 728 px wide, 1.2× its 607 px source. A larger vector or PNG logo would give an even sharper result.
* **Logo reveal:** the reveal is a cross-fade plus a clip wipe on the unchanged image.

## Application footage (real RULL app)

All footage comes from the **production build of the RULL app** (`npm run build` → `dist/`), served locally with the real `vercel.json` security headers. The only change to those headers is a widened connection policy for the local database. Playwright drove the real UI:

* **Viewport:** iPhone 15 Pro size, 393 × 852 pt with a 2× device pixel ratio, dark mode, `en-MY`, Asia/Kuala_Lumpur.
* **Recorded frame size:** headless Chromium's screencast sends frames at CSS-pixel size, so each recorded frame is **393 × 852 px**, not the 2× size. On screen the phone shows them at about 1.4–1.5×. Small text is readable but slightly soft; see the render report.
* **Taps and typing:** real touch taps and real typing.
* **Recording:** Chrome's screencast stream, at about 40–52 fps, with a timestamp for every frame.

| Clip | Route(s) | What was really done in the app | Frames · length |
| --- | --- | --- | --- |
| `dashboard` | `/` (Personal) | Dashboard loaded; eased scroll to *Income vs expenses* and *Spending by category* | 433 · 8.2 s |
| `switch` | `/` → `/transactions` | Tapped the workspace switcher → *RULL Demo Enterprise* (business dashboard) → *Activity* → the orange **+** (New transaction sheet) | 353 · 7.5 s |
| `receipt` | `/receipts` | Tapped *Receipts* → **Take photo** → the camera file input received `sample-mart-receipt.jpg` → upload and save → typed merchant and total → **Save details** → **Create transaction** (prefilled form) | 364 · 9.0 s |
| `tax` | `/tax` | Tapped *More* → *Tax*; YA 2025 estimate; scrolled the breakdown and relief categories | 510 · 9.7 s |
| `reports` | `/reports?period=this_month` (Business) | P&L with comparison; sideways scroll of the table; *Cash flow* tab; **Export** dialog (PDF / Excel / CSV) | 537 · 10.7 s |

These files rebuild the footage:

* `capture/capture.cjs` drives the five journeys.
* `capture/recorder.cjs` records the screencast frames, the timestamps and a log of every tap.
* The output goes to `build/footage/<clip>/` (frames plus `meta.json`). This folder is not in git because of its size.
* `src/export-clips.sh` keeps each clip as a reusable real-time 30 fps MP4 with its event log in `assets/footage/` (committed).

### What was added on top of the footage

The footage pixels are the app's own. The compositor adds the following:

* An iOS status bar (9:41, signal, Wi-Fi, battery) and the Dynamic Island, drawn over the top 54 pt that the app reserves for them.
* During capture, the iPhone's safe-area insets (54 pt top, 30 pt bottom) were applied with a small injected style. This reproduces what iOS gives the installed PWA, because a desktop browser reports zero safe areas.
* During capture, the toast notifications were moved 66 pt down so they sit below the status bar, as they do on a real iPhone. The app uses `env(safe-area-inset-top)` for this, and a desktop browser reports it as 0.
* Translucent touch circles at the logged tap positions.
* A white flash at the moment the receipt photo is taken.

## Demonstration data (isolated, local only)

* **Where it lives:** the data lives only in the **local, disposable Supabase stack**, under its own user `demo@rull.local`, display name "Hafirull". Production was never contacted; `capture/demo-reset.sh` refuses to run unless `API_URL` is `127.0.0.1` or `localhost`.
* **How it was created:** `capture/demo-seed.sql` creates it. The business workspace is created through the app's own `create_workspace` RPC.
* **Training mode:** not used. It allows one sample workspace at a time, but the commercial needed a personal **and** a business workspace to show switching, plus YA 2025 tax records, which training mode deliberately excludes. A separate local demo user meets the brief's "isolated demo environment" option instead.

| Brief | Used in the app | Shown |
| --- | --- | --- |
| Bank balance RM 12,850.50 | *Maybank Savings* ends at **RM 12,850.50** (the seed sets the opening balance so the ledger lands exactly there) | Accounts list; total balance RM 25,640.50 across 4 accounts |
| Monthly income RM 5,500 | December salary **RM 5,500.00** | Dashboard *Income* |
| Monthly expenses RM 2,180 | December **RM 2,180.00**: Shopping 660.00, Food & Drinks 620.00, Bills & Utilities 560.00, Transportation 340.00 | Dashboard *Expenses* and *Spending by category* (30 %, 28 %, 26 %, 16 %) |
| Category "Savings" | RM 1,000 monthly **transfer** to a *Savings* account. RULL never counts transfers as expenses, so savings are not in the RM 2,180 | Accounts (Savings RM 12,000.00) |
| Business "RULL Demo Enterprise" | Business workspace of that name | Switcher, business dashboard, reports |
| Sales RM 18,500 | December sales 6,200 + 4,850 + 3,950 + 3,500 = **RM 18,500.00** | Business *Income*, P&L |
| Expenses RM 9,250 | Equipment 4,300, Marketing 2,450, Software & Subscriptions 1,320, Utilities 1,180 = **RM 9,250.00** | Business *Expenses*, P&L |
| Profit RM 9,250 | **+RM 9,250.00** (18,500 − 9,250) | Business dashboard *Profit*, P&L *Net profit* |
| Owner drawings RM 2,000 | **RM 2,000.00** with the *Owner Drawings* category ("Not a business expense") | Business dashboard |
| Receipt: Sample Mart, RM 86.40, groceries and household items | `capture/sample-mart-receipt.jpg`: 7 items (26.90 + 13.50 + 15.90 + 7.20 + 4.30 + 9.80 + 8.80 = 86.40), dated 20/12/2026, printed *"DEMONSTRATION RECEIPT · NOT A REAL PURCHASE"* | Receipt capture, details, prefilled transaction |
| Tax YA 2025 | Employment RM 66,000 + bonus RM 5,500; reliefs: EPF 7,810 (limited by the app to RM 4,000), life insurance 2,400, SOCSO/EIS 297, lifestyle 2,150, medical check-up 450, medical insurance 1,800, sports 680 (left unconfirmed, so the app shows "1 claim isn't confirmed"); PCB RM 3,840; zakat RM 400 | The app's own engine and verified YA 2025 rules give **Estimated refund RM 2,585.67** (tax payable RM 1,254.33) |
| Charts and reports | July–November history: salary every month, two freelance jobs, business sales of RM 14–16k a month, and monthly card payments | Six-month chart; P&L vs November (sales RM 15,675) |

* **Business card:** the business card is paid off by transfers, so its balance ends at RM 0.00.
* **Totals:** every total on screen is calculated by the app from these records; none are typed into the video.

## Fonts

*Inter Display* (installed system font, SIL Open Font License) for all commercial typography; the app footage uses the app's own fonts.

## Audio

* **Music and sound effects:** all synthesised from scratch by `audio/make_audio.py` (NumPy). No samples, loops or third-party recordings, so there is no copyright or licence to clear.
* **Voice-over:** none (see the render report).
