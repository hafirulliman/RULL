# RULL commercial · asset report

## Brand assets (official, reused unchanged)

| Asset | Source in the repo | Used for |
| --- | --- | --- |
| Wordmark, dark-mode version (orange mark + light "RULL" letters), 607 × 144 | `public/brand/rull-wordmark-dark.png` → `assets/rull-wordmark-dark.png` | Logo reveal (00:10), the 360° turn (00:53) and the letters of the final lockup |
| Logo mark, transparent, 414 × 378 | `brand/rull-mark.png` → `assets/rull-mark.png` | Kept with the source (not on screen; the wordmark already contains the mark) |
| PWA icon (favicon), 512 × 512 | `public/icons/pwa-512.png` → `assets/pwa-512.png` | The wordmark flips into it (00:54–00:55); it then slides left for the final lockup |
| Light wordmark | `public/brand/rull-wordmark.png` → `assets/` | Reference copy |
| Brand words *Revenue · Utility · Liquidity · Legacy* | `brand/source/rull-brand-sheet.png` | On-screen typography |

All of these were generated from the supplied brand sheet by `scripts/generate-brand-assets.py`, which only crops the artwork and removes the background. The commercial copies these files as-is: it doesn't recolour, redraw or distort them.

* **Sizing:** the wordmark is shown at 728 px wide, 1.2× its 607 px source. A larger vector or PNG logo would give an even sharper result.
* **Logo reveal and lockup:** cross-fades, a clip wipe, rotations and a scale on the unchanged images. The final lockup shows the favicon beside the letters of the same wordmark image, cropped, not redrawn.

## Application footage (real RULL app)

All footage comes from the **production build of the RULL app** (`npm run build` → `dist/`), served locally with the real `vercel.json` security headers. The only change to those headers is a widened connection policy for the local database. Playwright drove the real UI:

* **Viewport:** iPhone 15 Pro size, 393 × 852 pt with a 2× device pixel ratio, dark mode, `en-MY`, Asia/Kuala_Lumpur.
* **Recorded frame size:** headless Chromium's screencast sends frames at CSS-pixel size, so each recorded frame is **393 × 852 px**, not the 2× size. On screen the phone shows them at about 1.4–1.5×. Small text is readable but slightly soft; see the render report.
* **Taps and typing:** real touch taps and real typing.
* **Recording:** Chrome's screencast stream, at about 40–52 fps, with a timestamp for every frame.

| Clip | Route | What was really done in the app | Frames · length |
| --- | --- | --- | --- |
| `dashboard` | `/` (Personal) | Dashboard loaded; eased scroll to *Income vs expenses* and *Spending by category* | 432 · 8.2 s |
| `accounts` | `/accounts` | Accounts page; eased scroll through bank, savings, cash and e-wallet | 292 · 5.2 s |
| `budgets` | `/budgets` | Opened on November 2026, then a real tap on *Next month*: December's bars slide to their values | 279 · 4.9 s |
| `recurring` | `/recurring` | Recurring bills (Netflix *In 5d*, TNB *In 6d* …); eased scroll down the list | 314 · 5.5 s |
| `library` | `/receipts` | Receipt library with four uploaded demonstration receipts; eased scroll to the grid; tap on *Stesen Minyak Contoh* opens it with its linked transaction | 290 · 6.2 s |
| `tax` | `/tax` | Tapped *More* → *Tax*; YA 2025 estimate; scrolled the breakdown | 510 · 9.8 s |
| `switch` | `/` | Tapped the workspace switcher → *RULL Demo Enterprise* (business dashboard) | 335 · 7.6 s |

* **Scroll speed:** `capture/retime.py` corrects the timestamps of frames that arrive late while the page scrolls, so every scroll eases in and out smoothly.

These files rebuild the footage:

* `capture/capture.cjs` drives the seven journeys.
* `capture/recorder.cjs` records the screencast frames, the timestamps and a log of every tap.
* The output goes to `build/footage/<clip>/` (frames plus `meta.json`). This folder is not in git because of its size.
* `src/export-clips.sh` keeps each clip as a reusable real-time 30 fps MP4 with its event log in `assets/footage/` (committed).

### What was added on top of the footage

The footage pixels are the app's own. The compositor adds the following:

* An iOS status bar (9:41, signal, Wi-Fi, battery) and the Dynamic Island, drawn over the top 54 pt that the app reserves for them.
* During capture, the iPhone's safe-area insets (54 pt top, 30 pt bottom) were applied with a small injected style. This reproduces what iOS gives the installed PWA, because a desktop browser reports zero safe areas.
* During capture, toast notifications were hidden so they do not cover the screens.
* Translucent touch circles at the logged tap positions.
* **Cards that rise out of the screen** (dashboard balance, budgets *Food & Drinks*): crops of a real recorded frame, lifted in 3D with an orange glow.
* **Spotlight** on the two bills due this week: the rest of the recorded screen is dimmed.
* **Floating paper receipts** in the receipts scene: the same four demonstration receipts that were uploaded into the app, shown as 3D paper.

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
| Receipts | Four generated receipts from fictional shops (`capture/make-receipts.cjs`), each printed *"DEMONSTRATION RECEIPT · NOT A REAL PURCHASE"*. Their totals and dates match transactions already in the demo data: Stesen Minyak Contoh RM 86.00 → *Petrol RON95*; Restoran Contoh RM 168.40 → *Family dinner*; Kedai Rumah Contoh RM 221.10 → *Home essentials*; Kedai Makan Contoh RM 18.50 → *Nasi lemak & teh tarik*. Uploaded with the app's **Upload** button; merchant, total and date typed in; linked with **Link existing** | Receipt library; one receipt opened with its linked transaction |
| Recurring bills | Monthly: Salary 5,500 (income), Monthly savings 1,000 (transfer), TNB electricity 286.40, Netflix 54.90, Unifi 300Mbps 139.00, Air Selangor 42.00, Takaful protection 200.00 | Bills scene (Netflix due in 5 days, TNB in 6) |
| Budgets | December: total RM 2,800, Food & Drinks 800, Transportation 450, Shopping 700 | Budgets scene (Food RM 180.00 left; Shopping close to the limit) |
| Tax YA 2025 | Employment RM 66,000 + bonus RM 5,500; reliefs: EPF 7,810 (limited by the app to RM 4,000), life insurance 2,400, SOCSO/EIS 297, lifestyle 2,150, medical check-up 450, medical insurance 1,800, sports 680 (left unconfirmed, so the app shows "1 claim isn't confirmed"); PCB RM 3,840; zakat RM 400 | The app's own engine and verified YA 2025 rules give **Estimated refund RM 2,585.67** (tax payable RM 1,254.33) |
| Charts and reports | July–November history: salary every month, two freelance jobs, business sales of RM 14–16k a month, and monthly card payments | Six-month chart; P&L vs November (sales RM 15,675) |

* **Business card:** the business card is paid off by transfers, so its balance ends at RM 0.00.
* **Totals:** every total on screen is calculated by the app from these records; none are typed into the video.

## Fonts

*Inter Display* (installed system font, SIL Open Font License) for all commercial typography; the app footage uses the app's own fonts.

## Audio

* **Music and sound effects:** all synthesised from scratch by `audio/make_audio.py` (NumPy). No samples, loops or third-party recordings, so there is no copyright or licence to clear.
* **Voice-over:** none (see the render report).
