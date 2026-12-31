# RULL — Architecture & Implementation Plan

This document is the plan of record for RULL. It explains *what* we are
building, *how* the pieces fit together, and *why* each decision was made.
It is updated as each phase lands.

---

## 1. Starting point

The repository was empty (no commits, no code, no deployment config), so RULL
is a greenfield build. Nothing existing had to be preserved or migrated.

---

## 2. Architecture overview

```
 iPhone / desktop browser (installed PWA)
 ┌──────────────────────────────────────────────┐
 │ React + TypeScript (Vite)                    │
 │  • Tailwind design system (light/dark)       │
 │  • TanStack Query: server data cache         │
 │  • Service worker: caches the app shell only │
 └───────────────┬──────────────────────────────┘
                 │ HTTPS, user's JWT (publishable key)
 ┌───────────────▼──────────────────────────────┐
 │ Supabase                                     │
 │  • Auth (email + password, invite-only)      │
 │  • PostgREST API  ──► PostgreSQL + RLS       │
 │  • Storage (private bucket, Phase 3)         │
 │  • Edge Functions (exports/OCR, later)       │
 └──────────────────────────────────────────────┘
 Hosting: Vercel (static build)   Source: GitHub
```

**Key principle — the database is the security boundary.** The browser only
ever holds the *publishable* key. Every table has Row Level Security (RLS);
a request is answered only with rows the signed-in user is allowed to see.
Changing an ID in the browser or calling the API directly does not bypass it.
Frontend filtering is for display only, never for security.

### Why these choices

| Choice | Reason |
| --- | --- |
| Supabase | Postgres (real relational integrity), built-in auth, storage and RLS in one place; generous free tier for two users. |
| TanStack Query | Handles loading/error/retry/caching of server data so components stay simple. Workspace-scoped query keys make cross-workspace data mixing impossible in the cache. |
| Tailwind v4 + CSS variables | One set of components; light/dark is a variable swap, not duplicate styles. |
| vite-plugin-pwa | Generates the manifest and service worker. Only static files are cached — financial data is always fetched live. |
| Zod | Validates input in the browser for friendly messages; the database re-validates with constraints. |
| No Redux / no UI kit | Fewer dependencies, a custom look that doesn't feel like a template. |

### Frontend structure

```
src/
  components/        shared UI (ui/ primitives, layout/ shell, brand/ logo)
  features/          one folder per domain: auth, workspaces, account, theme, settings, …
  pages/             route-level pages not owned by a single feature
  lib/               supabase client, env validation, query keys, errors, generated DB types
  styles/index.css   design tokens (light + dark)
supabase/
  migrations/        versioned SQL — the only way the schema changes
  tests/database/    pgTAP security tests (run: npm run db:test)
scripts/             brand asset generation, API isolation check
```

---

## 3. Authentication & workspace access

### Accounts

* Email + password via Supabase Auth. **Public sign-up is disabled** — the two
  accounts are created by the administrator (see `docs/SETUP.md`).
* Sessions use the PKCE flow, are stored in the browser and refreshed
  automatically. Signing out clears every cached query.
* Password policy: ≥10 characters with upper-case, lower-case and digits,
  enforced by Supabase Auth and mirrored in the UI.
* Password reset by email link (`/forgot-password` → `/update-password`).

### Workspaces

Every financial record belongs to exactly one **workspace**. Access to a
workspace is granted only by a row in `workspace_members`.

| User | Workspaces | Role |
| --- | --- | --- |
| User A | Personal (private) · Business | owner of both |
| User B | Personal (private) | owner |

* When an account is created, a database trigger creates its profile,
  preferences and **private personal workspace** in the same transaction.
* A personal workspace can never have a second member — enforced by a
  trigger, so even a future bug in an RPC cannot share it.
* Business workspaces are created through the `create_workspace` RPC, which
  makes the caller the owner. Clients cannot insert workspaces or memberships
  directly.
* Roles: `owner`, `admin`, `editor`, `viewer`. Every finance table's policies
  use `workspace_id in (select private.member_workspace_ids())` to read and
  `(select private.editable_workspace_ids())` to write (owner/admin/editor);
  viewers are read-only. (Phases 1–5 used per-row helpers
  `private.is_workspace_member()` / `can_edit_workspace()`; Phase 6 replaced
  them for speed. The rules are unchanged; see Phase 6.)
* Future: shared household or extra business members = a new
  `workspace_kind` value plus an invite RPC. No table needs rebuilding.

### Workspace switching in the UI

* `WorkspaceProvider` resolves the active workspace (local choice → last used
  on any device → personal) and only ever to one the user belongs to.
* Every workspace-scoped query key starts with `["ws", workspaceId, …]`, so
  switching shows the new workspace's data and can never display cached data
  from another one.

---

## 4. Database schema plan

Conventions for all tables: UUID primary keys, `created_at`/`updated_at`
(trigger-maintained), foreign keys with explicit `on delete` behaviour,
indexes on foreign keys and common filters, CHECK constraints for valid
values, RLS enabled with policies for every user-facing table.

**Money:** `numeric(19,4)` (exact decimal; never floating point), always in
**Ringgit Malaysia (RM)**. RULL has no other currencies, no currency columns
and no exchange rates (see "Ringgit only" below). Amounts are stored
**positive**; the transaction type gives the direction.

### Phase 1 — built ✅ (`20261221000100_foundation.sql`)

| Table | Purpose |
| --- | --- |
| `profiles` | Display name, avatar path (1:1 with `auth.users`). |
| `workspaces` | `kind` (personal/business), `owner_id`. Kind and owner immutable. One personal per user. |
| `workspace_members` | (workspace, user, role). Single source of truth for access. |
| `user_preferences` | Theme, last workspace, locale, notification settings. |
| `activity_logs` | Append-only audit trail; written only by server-side functions; never contains amounts. |

### Phase 2 — built ✅ (`20261221000200_core_finance.sql`)

| Table / object | Key columns / rules |
| --- | --- |
| `accounts` | workspace, name, `type` (cash, bank, savings, ewallet, credit_card, loan, investment, other), **signed** `opening_balance` (negative = owed, e.g. a credit card), `opening_date`, `include_in_total`, `archived_at`. Delete is blocked while transactions exist: archive instead. |
| `categories` | workspace, name, `kind` (income/expense), icon, colour, **`report_treatment`** (`normal`, `owner_drawing`, `owner_contribution`, `excluded`), `archived_at`. Defaults seeded for every new workspace (business and personal sets differ). Kind is locked once used. |
| `transactions` | workspace, `type` (income/expense/transfer), `account_id`, `transfer_account_id`, `amount` (> 0; for a transfer, the amount that leaves one account and arrives in the other), date, description, category (never on transfers; kind must match the type), notes, `recurring_id` + `occurrence_date`. |
| `tags`, `transaction_tags` | Free tags per workspace, de-duplicated case-insensitively (`set_transaction_tags` RPC, max 20). |
| `recurring_transactions` | Template + `frequency` (daily/weekly/monthly/yearly) × `interval_count`, start, optional end, `occurrences_done`, trigger-computed `next_due_date`, `paused`. |
| `budgets` | workspace, category (null = total spending), standing monthly `amount`, `alert_percent`. Expense categories only. |
| `account_balances` (view) | opening balance + income − expenses − transfers out + transfers in. `security_invoker`, so RLS applies. |
| `period_summary`, `monthly_totals`, `category_totals`, `budget_progress` | SQL functions (security invoker) that compute totals from real rows. |
| `post_recurring`, `skip_recurring` | Record or skip due occurrences. |

Every composite foreign key includes `workspace_id`, so a row can never point
at an account, category or tag in another workspace, even if a client sends
someone else's ID. All writes are audited in `activity_logs` (amounts are
never logged).

**Decisions made while building Phase 2 (in plain language):**

* **A transfer is one row, not two.** "RM 500 from Maybank to Cash" is a
  single record with a from-account and a to-account. It can't be half-saved
  or counted twice, and income/expense totals simply ignore the `transfer`
  type.
* **Owner drawings and contributions are categories with a special
  treatment.** In a business workspace "Owner Drawings" is shown separately
  and is *not* a business expense. In a personal workspace, money received
  from your business goes under "From Business", which is *excluded* from
  personal income, so the same ringgit is never counted as new income. Nothing
  is reclassified automatically: you pick the category.
* **Ringgit only.** Every account, transaction, budget and report is in RM
  (originally built multi-currency; removed before the first deploy, see
  "Ringgit only" below).
* **Exact money maths everywhere.** Postgres `numeric` in the database; in the
  browser, sums use whole numbers of 1/10,000 units (BigInt), so
  0.10 + 0.20 is exactly 0.30. Amounts are sent to the API as text.
* **Recurring payments are recorded when you confirm them.** When a bill is
  due, RULL shows it as due or overdue and you tap *Record* (or *Skip*).
  Nothing is posted behind your back, because real bills often vary. Dates
  never drift: the 31st becomes 30 Nov, 31 Dec, 28 Feb, 31 Mar. A unique
  index makes it impossible to record the same date twice, even from two
  devices at once.
* **Deferred:** split transactions (one payment across several categories)
  are not built. They need careful report rules.

### Phase 3 — built ✅ (`20261221000300_documents.sql`)

| Table / object | Key columns / rules |
| --- | --- |
| Storage bucket `receipts` | **Private**, 20 MiB per file, only JPEG, PNG, WebP, HEIC/HEIF and PDF. Created by the migration. Object path `{workspace_id}/{yyyy}/{document_id}/{file_id}.{ext}`, plus `{file_id}.thumb.jpg` previews. |
| `documents` | workspace, `doc_type` (receipt, invoice, bill, statement, tax, other), title/merchant, `document_date`, optional `total` (RM), notes. |
| `document_files` | One row per original: `storage_path`, optional `thumb_path`, original file name, MIME type, size, SHA-256, width/height. **Immutable** (no UPDATE). Up to 20 per document. |
| `transaction_documents` | Many-to-many links between transactions and documents (composite keys keep both in the same workspace). |
| `document_list` (view) | Documents with file/link counts, total size and a cover file, `security_invoker`. |
| Storage policies | Read: workspace members. Upload: editors, only to a well-formed path inside their workspace. Delete: editors, only files no row refers to any more. **No update policy**, so an original can never be overwritten. |

**Decisions made while building Phase 3 (in plain language):**

* **The file's real type is checked, three times.** The app reads the first
  bytes of each file (a `.jpg` that is really a web page is refused), the
  bucket refuses any other declared type or anything over 20 MB, and the
  database records the type and size from Storage's own record of the
  upload, not from what the app says.
* **Originals are never changed.** The photo or PDF you upload is stored
  byte-for-byte as tax evidence. A small JPEG preview is made in the browser
  for the receipts grid; it is a separate file.
* **Files open through links that expire.** The bucket is private; the app
  asks for a signed link valid for 10 minutes (5 for viewing), and only
  members of the workspace can get one.
* **Deleting a transaction keeps its receipts.** Evidence is never lost as a
  side effect; the receipt shows as "Not linked" in Receipts. Deleting a
  document is a separate, confirmed action that also removes its files.
* **Duplicates are caught** by comparing SHA-256 fingerprints within the
  workspace.
* **Recording from a receipt is your choice.** "Create transaction" fills in
  amount, date and merchant from the receipt; receipts with the same amount
  within a week are suggested for linking. Nothing is created automatically.
* **Deferred: reading receipts automatically (OCR).** It needs an external
  service and careful review rules; not built, and nothing pretends it is.
* The service worker never caches receipts or API responses, so private
  files are not left in the browser's offline cache.

### Phase 4 — built ✅ (`20261221000400_reports.sql`)

| Table / object | Key columns / rules |
| --- | --- |
| `report_lines(ws, from, to)` | Income and expense totals per category and treatment. Transfers are never included. Uncategorised items are grouped as "Uncategorised". |
| `report_account_activity(ws, from, to)` | Per account: opening balance, money in, money out, transfers in and out, closing balance. Closing balances match `account_balances`. |
| `log_export(ws, report, format, from, to)` | Records an export in `activity_logs` (`report.exported`): report type, format and dates only, never amounts. Only members, only known report types and formats. |

**Decisions made while building Phase 4 (in plain language):**

* **One report model for screen and files.** Each report is built once from
  database totals into a single table structure. The screen, CSV, Excel and
  PDF all draw that same table, so an export can't show different numbers
  from what you saw.
* **Totals come from the database.** PostgreSQL adds the amounts (exact
  `numeric`). The browser only adds those totals with whole-number
  arithmetic, never floating point.
* **Profit & loss (business) / Income statement (personal):** income and
  expenses by category, net profit or net savings, % of section, and an
  optional comparison with the previous period of the same length. Owner
  contributions and drawings are listed separately, under "Owner movements
  (not part of profit)". Categories marked "excluded" are shown under "Not
  counted in totals". Transfers are left out completely.
* **Cash flow:** opening, money in, money out, transfers in and out, and
  closing for every account. Money in and out include everything, including
  owner movements and excluded categories, so the balances add up.
* **Monthly:** income, expenses, net and savings rate (margin for business)
  per month, with the chart.
* **Transactions:** the full ledger. The screen shows the first 200; exports
  include everything, read 1,000 rows at a time.
* **Everything is in RM.** Each report says "Amounts in RM"; money column
  headers in CSV, Excel and PDF end in "(RM)".
* **Exports are made on your device.** CSV is RFC 4180 with a UTF-8 BOM so
  Excel shows non-English text correctly. Text that starts with `= + - @` gets
  a leading apostrophe so a spreadsheet can't run it as a formula (CSV
  injection). Excel files hold real numbers formatted `#,##0.00`.
  PDFs are A4 with the RULL wordmark (unaltered, aspect ratio kept), page
  numbers, and "Not an official or audited statement". On iPhone the share
  sheet opens ("Save to Files", Mail…); elsewhere the file downloads.
* **The PDF and Excel libraries load only when you export.** They are kept
  out of the main bundle.
* **Deferred:** `financial_snapshots` (closing a period) and `export_jobs`
  (server-side exports). Exports are fast enough in the browser, and the
  activity log already records them.

### Phase 5 — built ✅ (`20261221000500_tax.sql`, `20261221000600_tax_rules_ya2025.sql`)

Tax data belongs to a **person**, not a workspace. Every tax table is keyed by
`user_id` with RLS `user_id = auth.uid()`, so the other user can never see it,
even though both of you can be in a shared workspace one day.

| Table | Key columns / rules |
| --- | --- |
| `tax_rule_sets` | One row per Year of Assessment (YA) and version: `definition` (tax bands, reliefs and their limits, rebates, notes), `sources` (official LHDN URLs with the date read), `status` (`verified` / `draft` / `withdrawn`), `verified_on`. A `verified` row must have a date and at least one source. Signed-in users can read; **nobody can write from the app**. Rules are added or corrected only by a new migration, and a correction is a new version. |
| `tax_years` | Per user per YA (one each): residency, marital status, OKU, spouse has no income / is OKU, `status` draft or filed, `filed_on`, `rule_set_id`. The user and YA can't be changed afterwards. A pinned rule set must be a verified one for the same YA. |
| `tax_income_items` | Employment, business, rental, interest, dividend, pension, other: description, amount ≥ 0, optional source workspace and dates. The source workspace must be one the user belongs to. |
| `tax_relief_claims` | Relief code (from the rule set), amount or number of children, description, **`confirmed`** (default off), notes. |
| `tax_payments` | PCB/MTD, instalments (CP500), zakat/fitrah, other: amount > 0, date, reference. |
| `tax_claim_documents` | Links a claim to receipts (documents) as evidence. You must be a member of the receipt's workspace. |

A database trigger makes a **filed** year read-only: income, claims and
payments can't be added, changed or deleted until you reopen it.

**Decisions made while building Phase 5 (in plain language):**

* **The rules are data, the calculator has no tax figures of its own.** Each
  YA's rates and limits live in a rule set that was copied from LHDN's own
  documents, with the links shown under the estimate. The calculator
  (`src/features/tax/engine.ts`) only follows that data. It checks the data
  against a strict format first; a rule set that fails is never used.
* **YA 2025 is verified; YA 2026 is not.** YA 2025 (income earned in 2025,
  filed in 2026) comes from LHDN's tax-rate page and the official Form BE
  YA 2025 explanatory notes (tax schedule, Part G reliefs G1–G22, rebates in
  B21, approved gifts in Part F), read on 21 Dec 2026. LHDN had not yet
  published the YA 2026 notes, so a YA 2026 record shows "Rules for YA 2026
  aren't verified in RULL yet". Your income and payments are saved, but no
  estimate is made.
* **Checked against LHDN's own example.** The tests load the YA 2025 rule
  set straight from the migration and reproduce the notes' worked example
  (chargeable income RM45,500 → tax RM1,230.00), plus the cumulative tax at
  every step of the published schedule.
* **Calculation order** (as on Form BE): aggregate income − approved gifts
  (the 10% limit applied) = total income − reliefs = chargeable income → tax
  by the resident scale → − rebates (RM400 self and RM400 spouse at
  RM35,000 or less; zakat, up to the tax) = tax payable − PCB, instalments and
  other tax paid = **balance to pay or refund**. Exact whole-number
  arithmetic; tax is rounded to the sen.
* **Limits are applied for you.** Each relief has its own limit and some share
  one (e.g. G6–G8 medical together ≤ RM10,000; G2 parents ≤ RM8,000 with
  the check-up ≤ RM1,000 inside it). The estimate marks a relief "(limited)"
  when less than claimed was allowed.
* **You confirm every relief.** Only claims where you ticked "I qualify for
  this relief and keep the evidence" are counted. Unconfirmed claims are
  listed and named in a warning. Receipts from any of your workspaces can be
  attached as evidence.
* **Business income is your choice.** You can start a business income line
  from a RULL business's net profit for that year (a loss counts as zero).
  RULL warns that tax needs *statutory* income (adjusted income less capital
  allowances), which it doesn't calculate. Owner drawings are never income.
* **What isn't calculated is said, not guessed:** non-resident tax (no
  verified rate in these sources; the estimate is replaced by a notice), the
  2% tax on dividends above RM100,000, the umrah departure-levy rebate,
  section 110 and 132/133 tax credits, tax-exempt income, and gifts with
  their own limits (libraries, medical equipment, artefacts, paintings).
* **Filing locks the record.** "Mark as filed" pins the exact rule-set
  version, so a later correction to the rules never changes a filed estimate.
  "Reopen" unlocks it.
* **Changed from the plan:** the person's situation is stored per year on
  `tax_years` (residency and family change between years) rather than in a
  separate `tax_profiles` table. There is no `tax_calculations` snapshot: a
  filed year keeps its inputs and its pinned rule-set version, and the
  calculator gives the same answer from them every time.
* **Network access:** reading LHDN's site needed `www.hasil.gov.my` and
  `ef.hasil.gov.my` to be allowed for the development environment. The app
  itself never contacts LHDN.

### Phase 6 — built ✅ (`…0800_rls_performance.sql`, `…0900_notifications.sql`)

**Security review.**
* Checked every table, view, function, grant and bucket against the
  security rules of the original brief. Nothing was found open, and the
  check is now permanent: `06_security_guards.test.sql` fails if any public
  table has RLS off or no policies, if a policy applies to `public`, if
  signed-out visitors (`anon`) have any table privilege or can run any
  function, if a function doesn't pin `search_path`, if a view isn't
  `security_invoker`, if a bucket is public, or if an index is duplicated.
  A rolled-back experiment confirmed it catches an unprotected table and
  function.
* The post-login redirect only accepts same-site paths (no `//evil.com`).
* Zod runs in "jitless" mode, so the production CSP needs no `unsafe-eval`.
* No `dangerouslySetInnerHTML`, `eval` or unsafe `_blank` links; console
  logging is development-only; no key values in the build or Git history;
  `npm audit --omit=dev`: 0 vulnerabilities.

**Performance.**
* Tested with 52,000 transactions in one workspace. RLS helper functions
  were being called once per row, so the 0800 migration replaced them with
  set-returning versions wrapped in `(select …)`, which Postgres evaluates
  once per query. Same rules, re-verified by every pgTAP and isolation test:

  | Query (52k rows) | Before | After |
  | --- | --- | --- |
  | Account balances | 1,399 ms | 25 ms |
  | Transactions list | 459 ms | 9 ms |
  | Search | 998 ms | 74 ms |
  | Cash flow report | 939 ms | 28 ms |
  | Count | 282 ms | 8 ms |

* Removed one duplicate index (it was on the exchange-rate table, which no
  longer exists; migration 0700 was dropped with it).
* Brand images also ship as lossless WebP at the sizes actually displayed
  (same pixels, same artwork; the originals are untouched). On a throttled
  "slow 4G" iPhone profile, the first visit is ready in about 2.5 s with
  97 KB of JavaScript; later pages in about 1.3 s, loading no new JavaScript
  (served by the service worker).

**PWA and iPhone.**
* iPhone launch (splash) screens for 10 iPhone sizes, light and dark,
  generated from the official icon by `npm run brand:assets`. They aren't
  pre-cached, because each phone downloads only its own.
* An automated sweep on iPhone SE, 13 and 15 Pro Max (light and dark) checks
  sideways scrolling, 16 px inputs (no zoom), ≥44 px tap targets, tab bar
  overlap and the add-transaction sheet. It found 40 px icon buttons, 20 px
  links, a small toggle row and a sideways-scrolling table that couldn't be
  reached by keyboard, all fixed.
* **Colour contrast:** white text on the brand orange is below 4.5:1, so
  filled buttons use a deeper shade of the same orange
  (`--color-brand-solid`; see "Rebrand to RULL" for the current values). Grey helper text and the red/green/amber
  colours were also darkened slightly in light mode. **The logo files and
  artwork are unchanged.** axe finds 0 WCAG A/AA problems on 10 pages in
  light and dark, and Lighthouse scores the sign-in page 99 (performance),
  100 (accessibility) and 100 (best practices).
* **Offline:** opening RULL with no connection used to show the splash
  forever. It now says "You're offline" and continues by itself when the
  connection returns. While using the app, a banner explains that nothing
  can be loaded or saved. Data is never stored on the phone for offline use.

**Notifications (in-app reminders).**
* A bell (top bar on iPhone, sidebar on desktop) shows reminders across all
  your workspaces: recurring items due within N days or overdue, budgets at
  their alert level or over, and the tax return deadline from 60 days before
  until the year is marked filed. Tapping one switches to the right
  workspace and opens the page; each can be dismissed. A dismissal is tied
  to the situation (due date, month, level), so a new occurrence appears
  again.
* Settings → Notifications: turn each kind on or off, and choose how many
  days ahead (0–14). Stored in `user_preferences.notifications`, capped at
  16 KB by a database check.
* Reminders are worked out in the browser from data the user can already
  read under RLS, so no new access paths exist.
* Filing deadlines come from a new **YA 2025 rule set version 2**: version 1
  plus LHDN's deadlines (Form BE 30 April 2026, Form B 30 June 2026), from
  LHDN's 2026 filing leaflet (sources stored with the rule set). A pgTAP test
  proves v2 changes nothing else. Years with a filed record keep the
  version they were filed with.
* **Not built:** push notifications to the phone's lock screen, and email.
  They need a push service (VAPID keys, an Edge Function, a scheduler and
  per-device subscriptions); on iPhone they also need iOS 16.4+ and the app
  installed. Reminders show only when RULL is opened.

**Deployment readiness.**
* GitHub Actions CI (`.github/workflows/ci.yml`): typecheck, lint, unit
  tests, build, secret scan and audit; then a throwaway Supabase with all
  migrations, pgTAP, real-API isolation and a types check. No secrets.
* Linting added (`oxlint`: bugs, React hooks, accessibility).
* Backup **and restore** rehearsed end to end (database + receipt files);
  `npm run restore:receipts` added. See `SETUP.md` §5.
* `vercel.json` caches brand images for a day (other files were already
  handled).
* Production deploy itself is for the owner to do: it needs the owner's
  Supabase and Vercel accounts. `SETUP.md` has the checklist, the
  post-deploy smoke test and a real-iPhone checklist.

### Rebrand to RULL

The app was renamed from LUMA to RULL before its first production deploy.

* **Artwork:** `brand/source/rull-brand-sheet.png` is the supplied brand sheet,
  kept unchanged. `scripts/generate-brand-assets.py` crops the logo mark and
  the horizontal logo from it, and removes the white background by colour
  unmixing (each edge pixel is treated as a blend of white and its nearest
  solid ink colour, so smooth edges are kept). Nothing is redrawn.
* **App icon and favicon:** the mark on a white square, at the size and
  position measured from the sheet's "Favicon / App icon" tile. iOS and
  Android round the corners themselves. iPhone launch screens are rebuilt
  from it.
* **Dark mode:** the horizontal logo's "RULL" letters are dark grey and
  would disappear on the dark background. In dark mode only those letters
  are shown light (`#F4F4F5`); the orange mark is unchanged. The light-mode
  file is the sheet's artwork as is.
* **Colours:** brand `#FE720A` (median of the mark). White text on it is
  2.75:1, below the 4.5:1 minimum, so filled buttons, the add button and
  switches use `#C15301` (4.67:1), and orange text uses `#AD4A01` (≥4.5:1
  on white and on the pale orange background). Chart colours are unchanged.
* **Name:** every visible "LUMA" is now "RULL", including texts stored in
  the database (default display name, tax notes). The migrations had not
  been deployed, so they were edited in place and the local database was
  rebuilt; this is not allowed once production exists. Browser storage keys
  changed too (`rull.*`), so anyone signed in locally signs in again. The
  local Supabase project ID stays `luma` (it only names Docker containers on
  a developer's computer).
* **Budget icon:** the piggy bank is now a target (navigation, Budgets page,
  reminders). Savings accounts and the category icon choices keep it.

### Ringgit only

Also before the first production deploy, RULL was changed to work only in
Ringgit Malaysia. Earlier phases supported several currencies (per-account
currency, a "received" amount for transfers between currencies, exchange
rates you typed in, and a combined report view). All of that is gone:

* **Database:** no `currency` columns (accounts, transactions, documents),
  no `base_currency` (workspaces), no `default_currency` (preferences), no
  `transfer_amount` (a transfer moves one amount), no `exchange_rates`
  table. Summary and report functions return one RM total instead of one row
  per currency. `create_workspace` takes a name only. The migrations were
  edited in place (nothing was deployed), and a pgTAP test now fails if any
  of these columns or the table come back.
* **App:** amounts always show as RM (`RM1,234.50`), typed amounts allow at
  most 2 decimals (sen), there are no currency pickers, no Exchange rates
  page or link (`/settings/exchange-rates` is now "Page not found"), and no
  "not converted" notes.
* **Foreign spending:** record it in RM at the amount your bank or card
  actually charged; put the original foreign amount in the notes if useful.
* **Impact:** a database created from the old migrations must be rebuilt
  (`supabase db reset` locally). No production database existed, so no real
  data was affected. The tax rule file keeps `"currency": "MYR"`, which just
  states that LHDN figures are in ringgit.

### Training mode (`…20261222000100_training.sql`)

For showing a new user how RULL works without exposing real money. Settings →
**Training mode** → *Start with personal sample* or *Start with business
sample*.

* **What it is:** a separate workspace flagged `is_training`, filled with
  fake RM data covering the last 3 months (accounts, income, expenses,
  transfers, a credit-card payment, owner drawings for business, tags,
  budgets and recurring bills, one due today so a reminder shows). Dates are
  relative to the day it is started, and none are in the future.
* **Kept apart from real data:** its own accounts, categories and totals,
  like any workspace. Only its owner can see it (normal workspace RLS), and a
  trigger stops anyone else ever being added. While it is open, the bell
  shows only its reminders and the Tax page is hidden (tax records belong to
  the user, not a workspace). Outside it, reminders and the tax "import from
  business" list ignore it. Reports and exports from it say
  "(SAMPLE DATA)" next to the workspace name. A banner on every page says
  it's sample data, with an Exit button.
* **One at a time**, and it doesn't count toward the 10-business limit.
  `is_training` can't be changed by the client (no grant, plus a trigger).
* **Reset** deletes it and creates a fresh copy; **End training** deletes it
  and everything in it (receipt files uploaded during training are removed
  first, as SQL can't delete Storage objects; `end_training` refuses while
  any receipt is still attached). Real workspaces are never touched: tested
  by counting real transactions before and after.
* **Deploying:** run the new migration file in the Supabase SQL Editor after
  the other eight. It only adds a column, indexes, triggers and functions;
  existing data is unchanged.

---

## 5. UI/UX plan

* **Mobile first.** Bottom tab bar (Home, Activity, Receipts, Reports, More)
  with safe-area padding; sheets slide up from the bottom for one-handed use.
  Desktop gets a sidebar with the workspace switcher at the top.
* **Design tokens** (`src/styles/index.css`): brand orange `#FE720A` (sampled
  from the RULL logo mark), white/soft-grey surfaces in light mode,
  charcoal surfaces in dark mode; same layout in both. Filled buttons with
  white text use `brand-solid` `#C15301` (same hue, deeper) to meet 4.5:1
  contrast.
* Inter variable font with tabular figures for amounts.
* Every data view has loading (skeleton), empty, and error states; destructive
  actions use a confirmation dialog; feedback via toasts.
* Touch targets ≥44 px; inputs are 16 px on touch devices (prevents iOS zoom);
  reduced-motion respected; focus rings and dialog focus trapping for keyboard
  users.
* Every module is now built; nothing shows sample numbers.

---

## 6. Development phases

| Phase | Scope | Status |
| --- | --- | --- |
| 1 Foundation | Architecture, design system, brand assets, responsive shell, auth, workspaces + switching, Supabase integration, RLS, tests | **Done** |
| 2 Core finance | Accounts, categories, transactions, transfers, recurring, dashboard, budgets | **Done** |
| 3 Documents | Receipt capture/upload, storage policies, attachments | **Done** |
| 4 Reports | Analytics, reports, PDF/CSV/XLSX export | **Done** |
| 5 Tax | Verified LHDN rules, tax profiles, records, calculations | **Done** |
| 6 Finalisation | iPhone testing, security review, performance, notifications, deployment readiness | **Done** (production deploy: owner, see SETUP.md) |

---

## 7. How Phase 1 was verified

| Check | How | Result |
| --- | --- | --- |
| Database security | 34 pgTAP tests (`npm run db:test`) impersonating two users and anon | Pass |
| API isolation | `npm run verify:isolation` — real sessions through the REST API | 12/12 pass |
| UI flows | Playwright: redirect to login, validation, wrong password, login, create business workspace, switch (mobile sheet + desktop menu), persistence across reload and in the database, dark mode, sign-out lock, User B sees only own data | 18/18 pass |
| Password reset | Playwright + local mail catcher: request → email → link → weak password rejected → new password → dashboard; foreign-browser link explained | Pass |
| Production build | Built output served with the production CSP headers: no CSP violations, service worker registers, manifest valid | Pass |
| Unit tests | `npm test` (env key safety, CSP hash guard, validation, helpers) | 17/17 pass |

---

## 7b. How Phase 2 was verified

| Check | How | Result |
| --- | --- | --- |
| Database rules | 58 new pgTAP tests (92 in total): seeding, currency forced from account, same- and cross-currency transfers, rejections (same account, wrong category kind, zero/negative, cross-workspace), balances, transfers excluded from totals, owner drawings and "From Business" excluded, budgets, month-end recurring dates, duplicate-occurrence protection, tag de-duplication, second user and viewer blocked, workspace deletion | 92/92 pass |
| API isolation | `npm run verify:isolation` extended to every finance table and view, read/edit/delete by ID, inserting into another workspace, borrowing another user's account, summaries, tagging | 29/29 pass |
| UI flows (iPhone + desktop dark) | Playwright: first-run prompt → add accounts (incl. credit card owed) → add expense/income/transfer with tags → balances and dashboard totals cross-checked **against the database** (incl. 0.10 + 0.20) → search → edit keeps tags → delete → budgets over/left → recurring overdue → Record creates month-end dates → categories → chart, tooltip and table view → second user sees nothing | 33/33 pass |
| Phase 1 regression | Phase 1 Playwright suite re-run | 18/18 pass |
| Production build | Served with production CSP: dashboard chart (lazy-loaded), tooltips and all new pages, no violations | Pass |
| Unit tests | `npm test`: exact money maths, parsing, formatting, periods | 37/37 pass |

Bugs found by this testing and fixed before commit: the dashboard grid could
grow wider than an iPhone screen (pushing the tab bar off-screen); a
desktop-only button showed on mobile (class-merge order: `cn()` now uses
`tailwind-merge`); deleting a workspace with transactions was blocked by the
audit trigger.

---

## 7c. How Phase 3 was verified

| Check | How | Result |
| --- | --- | --- |
| Database rules | 32 new pgTAP tests (124 in total): private bucket, size and type limits, path validation (incl. path traversal), type/size taken from Storage, file row requires a real upload in the right workspace, missing preview tolerated, files immutable, links, deleting a transaction keeps its receipt, second user and viewer blocked (rows and storage objects) | 124/124 pass |
| API isolation | `npm run verify:isolation` extended to documents, files and the bucket through the real Storage API: signed links, download, list, upload, delete, linking, signed-out access, public URL, overwrite, deleting a file in use | 48/48 pass |
| UI flows (iPhone + desktop dark) | Playwright: photo upload → preview via signed link → details → create transaction from receipt (prefilled, linked) → renamed HTML "jpg" rejected → duplicate detected → PDF + extra page → PDF opens via signed link → "Not linked" filter → attach while adding a transaction → paperclip on the row → deleting the transaction keeps the receipt → deleting the document removes rows **and stored files** → second user sees nothing, even by document ID. Each step cross-checked against the database and the bucket | 34/34 pass |
| Regression | Phase 1 (18/18) and Phase 2 (31/31) browser suites re-run | Pass |
| Production build | Production CSP: receipt thumbnails and full images load, no violations | Pass |
| Backup script | `npm run backup:receipts` against the local stack: downloads and verifies all files; re-run skips them; a damaged local copy is re-downloaded | Pass |
| Unit tests | `npm test` incl. file-type detection | 40/40 pass |

---

## 7d. How Phase 4 was verified

| Check | How | Result |
| --- | --- | --- |
| Database rules | 28 new pgTAP tests (152 in total): P&L totals match `period_summary`, owner drawings and contributions reported separately, no transfer lines, currencies kept apart, opening and closing balances (closing = live balance; one period's closing = the next one's opening), exchange-rate rules, export log, second user blocked | 152/152 pass |
| API isolation | `npm run verify:isolation` extended to exchange rates (read, edit, insert), all report functions, the export log and signed-out access | 60/60 pass |
| UI + files (desktop + iPhone) | Playwright on a seeded business with known numbers. P&L, KRW-only, combined view with a user-entered rate, cash flow, monthly, ledger and last year all checked on screen **against the database**. Every export downloaded and opened: CSV parsed (BOM, quoting, formula guard, Korean text, KRW without decimals, cross-currency transfer), Excel read with openpyxl (numbers, formats, dates, bold totals), PDF read with pdftotext/pypdf (figures, footer, disclaimer, wordmark embedded at its original 755×203). Exports logged without amounts. Rate validation and duplicate-date message. No sideways scrolling on iPhone. Second user sees nothing. | 60/60 pass |
| Regression | Phase 1 (18/18), Phase 2 (31/31), Phase 3 (34/34) browser suites | Pass |
| Production build | Production CSP: PDF, Excel and CSV exports work (no `eval`, logo loads), no violations; service worker caches no API data | Pass |
| Unit tests | `npm test`: CSV escaping, exact conversion and rounding, export number formats, P&L, cash flow, monthly builders, previous period, rate selection, file names | 60/60 pass |

Bugs found by this testing and fixed before commit: in the ledger export, a
cross-currency transfer's received amount was formatted in the sending
currency (9,000 KRW as "9000.00"); same-currency transfers repeated their
amount in "Received". The on/off switch knob sat outside its track (it also
affected the account form). The export libraries were bundled into the main
download.

## 7e. How Phase 5 was verified

| Check | How | Result |
| --- | --- | --- |
| Database rules | 30 new pgTAP tests (182 in total): rule sets need a source and date to be verified and can't be written from the app; one record per person per YA; YA and owner can't change; only a verified rule set for the same YA can be pinned; a filed year blocks adding, changing and deleting; reopening works; a business income source must be your own workspace; the second user can't read, add to, change, delete or link anything of the owner's | 182/182 pass |
| API isolation | `npm run verify:isolation` extended to every tax table, rule-set writes, using someone else's workspace as an income source, attaching someone else's receipt, and signed-out access | 78/78 pass |
| Calculator | `npm test`: synthetic rules (bands, limits, shared limits, rebates, zakat, unconfirmed and unknown claims, non-residents) and the **shipped YA 2025 rule set**: LHDN's worked example (RM45,500 → RM1,230.00), every step of the tax schedule, the RM35,000 rebate edge, a realistic family case, the 10% gift limit, the non-resident notice and the dividend warning | 77/77 pass |
| UI (desktop + iPhone) | Playwright: create YA 2025, married with spouse relief, salary, EPF (limited to RM4,000) with a linked receipt, lifestyle (limited), two children, an unconfirmed claim, PCB and zakat. The estimate matched a hand calculation (chargeable RM72,500, tax RM4,175, payable RM3,875, refund RM325). Non-resident notice; filed = read-only and refused by the database; reopen; YA 2026 shows "not verified"; on iPhone the estimate comes first with no sideways scrolling; the second user sees nothing in the app or through the API | 33/33 pass |
| Regression | Phase 1 (18/18), Phase 2 (31/31), Phase 3 (34/34), Phase 4 (60/60) browser suites | Pass |
| Production build | Tax page under the production CSP: no violations; service worker registered | Pass |

Fixed during testing: the iPhone layout put the estimate below a long
checklist (now first), "per children" wording, and a "RM 0.00" total shown
for a relief with only an unconfirmed claim.

## 7f. How Phase 6 was verified

| Check | How | Result |
| --- | --- | --- |
| Database rules | 19 new pgTAP tests (201 in total): the security guards above, YA 2025 v2 = v1 plus filing dates only, notification preferences size limit | 201/201 pass |
| API isolation | `npm run verify:isolation` re-run after the RLS rewrite | 78/78 pass |
| Every browser suite | Phases 1–5 suites re-run against the final code, each from a clean reset | 18 + 31 + 34 + 60 + 33 pass |
| Reminders (iPhone + desktop) | Playwright: bill due today, budget over in the business workspace and an overdue tax return appear in urgency order; a bill 10 days out doesn't (default 3 days); tapping a reminder switches workspace; dismiss survives reload; changing days ahead and switching budgets off take effect and are saved; marking the year filed clears the tax reminder; the second user sees none of it | 20/20 pass |
| Production build | Under the real CSP and headers: 9 pages and the reminders sheet with no CSP violations or console errors; service worker active; offline launch and in-app offline banner; recovers by itself | 7/7 pass |
| iPhone sweep | SE, 13, 15 Pro Max × light/dark: overflow, input size, tap targets, tab-bar overlap, add sheet | No problems |
| Accessibility | axe (WCAG 2.1 A/AA) on 10 pages in light and dark, plus the reminders sheet, its empty state and the offline screens; Lighthouse on sign-in | 0 violations; 99/100/100 |
| Performance | 52k-transaction workspace, before/after timings above; throttled iPhone loads | See Phase 6 |
| Backup and restore | Local stack: data dump + receipts backup → database rebuilt from migrations → restore → identical row counts in every table, old passwords work, receipt downloads and matches its hash, second user still isolated. Done three times, the last with the exact commands in `SETUP.md` | Identical |
| Unit tests | `npm test` incl. reminder rules (windows, tones, keys, dismissal, ordering, defaults) | 88/88 pass |
| Lint, typecheck, audit | `npm run lint`, `tsc -b`, `npm audit --omit=dev` | Clean, 0 vulnerabilities |

Found and fixed by this testing: slow RLS on large workspaces; contrast of
white-on-orange buttons and light-mode helper text; small tap targets;
offline launch stuck on the splash; and, in the restore rehearsal, that a
naive restore would silently point tax years at missing rule sets (the
documented procedure prevents it, and the load fails rather than restoring
bad data).

Correction: the Phase 5 report said lint was clean, but the project had no
lint command at the time, and that error was hidden. Linting was added in
Phase 6, and it reported one issue (an intentional, accessible focusable
scroll area, now allowed in the config).

## 7g. How the Ringgit-only change was verified

| Check | How | Result |
| --- | --- | --- |
| Database rules | Database rebuilt from the edited migrations. Currency and cross-currency tests replaced by RM-only ones: transfers move one amount, e-wallet top-up balances, one summary row, report functions have no currency output, and none of the removed columns or the `exchange_rates` table exist | 203/203 pass |
| API isolation | `npm run verify:isolation` (exchange-rate checks removed with the table) | 74/74 pass |
| Unit tests | RM formatting and input (2 decimals, "RM" prefix accepted), report builders without conversion, ledger has a single Amount column | 83/83 pass |
| Every browser suite | Each from a clean reset. The reports suite now uses an RM e-wallet instead of a won account, and checks there is no currency picker, no conversion wording, no Exchange rates link, and that the old page is gone | 18 + 31 + 34 + 54 + 33 + 20 pass |
| Production build, iPhone sweep, accessibility | Same checks as Phase 6 | 7/7 pass; no problems; 0 violations |
| Lint, typecheck | `npm run lint`, `tsc -b` | Clean |

The Phase 2 and Phase 4 tables above describe what was tested at the time,
including the multi-currency tests that have since been replaced.

## 7h. How training mode was verified

| Check | How | Result |
| --- | --- | --- |
| Database rules | pgTAP `08_training`: start creates sample data next to the real personal workspace, nothing dated in the future, real workspace untouched, one at a time, flag can't be changed, can't be shared, another user sees nothing, end deletes only the training workspace, can start again | 221/221 pass (all files) |
| Browser, iPhone | New suite: start from Settings, banner, switcher label, sample balance differs from real, only sample reminders, tax hidden, report stamped "(SAMPLE DATA)", other user sees nothing, Exit, real reminders exclude training, reset, end (real transaction count unchanged), business sample | 21/21 pass, dev and production build |
| Everything else | Unit, isolation, every earlier browser suite, iPhone sweep | All pass |

---

## 8. Risks & open items

1. **Brand asset resolution.** The logo is cropped from a 1448×1086 brand
   sheet marked "Draft 1": the mark is about 414 px wide, enough for every
   icon size (the 512 px icon needs it at 323 px), but the wordmark is only
   607 px wide. When the logo is final, supply it as SVG (or large PNGs of
   the mark and horizontal logo on transparent backgrounds) and re-run
   `npm run brand:assets`.
2. **Tax rules need adding each year.** Only YA 2025 is verified. YA 2026
   must be added from LHDN's YA 2026 Form BE notes once published (Budget
   2026/2027 changes are expected), as a new migration. The estimate is not
   an assessment; LHDN's is final. Items listed in Phase 5 as "not
   calculated" (non-resident tax, dividend tax, departure-levy rebate,
   s110/s132/s133 credits) are flagged, not estimated.
3. **Supabase free tier** pauses inactive projects and has no automated
   backups you can restore from. See backup recommendations in `SETUP.md`.
4. **Auth email delivery.** Supabase's built-in email sender is heavily
   rate-limited and meant for testing; configure custom SMTP for reliable
   password-reset emails.
5. **iPhone PWA specifics.** Installed web apps have separate storage from
   Safari (password-reset links open in Safari — handled with a clear
   message). Camera capture uses the standard file input, which works in
   installed PWAs.
   **Tested in emulation only:** all iPhone testing ran in Chromium at real
   iPhone sizes, not in Safari on a real iPhone. Use the checklist in
   `SETUP.md` §8 once on each phone.
6. **Deleting a user** is deliberately blocked while they own workspaces
   (`on delete restrict`) so financial history can't vanish by accident.
7. **Deleting a whole workspace** removes its database rows (including
   receipts), but Storage files can only be removed through the Storage API,
   so they'd be left behind (the restore rehearsal found 14 such files from
   deleted test users). No screen deletes workspaces or closes accounts
   today. That isn't built; if added, it must delete the workspace's files
   first.
8. **File type checks** look at the first bytes in the browser and the
   declared type on the server; the server does not re-read file contents.
   Files are only ever served back with their stored image/PDF type through
   short-lived links, so a disguised file cannot run as a web page.
9. **PDF characters.** PDFs use the built-in Helvetica font, which covers
   English and Western European text only. Other characters (e.g. Korean
   names, emoji) print as "?" and the PDF says so; CSV and Excel keep them.
   Embedding a full Unicode font would add about 1 MB to each export.
10. **Ringgit only.** RULL cannot hold foreign-currency accounts. Spending
   abroad is recorded at the RM amount charged. Adding currencies back later
   would need new columns and a data migration.
11. **Development-tool advisories.** `npm audit` reports moderate issues in
   build-only packages (glob/minimatch, used by the PWA build tool workbox-build).
   `npm audit --omit=dev` (what ships to the browser) reports none.
12. **Offline** use is not a goal for v1; the app shell loads offline but data
   requires a connection.
13. **Tax records are not in the activity log.** The activity log is per
   workspace and tax records belong to a person, so changes to tax records
   aren't logged there. Each row still has `created_at` and `updated_at`.
14. **Some relief conditions can't be checked by RULL** (e.g. G11 is for
   women only, G21(ii) once every three years, G22 only one of (i) or (ii)).
   They're shown in each relief's help text, and you confirm each claim.
15. **No push or email notifications.** Reminders appear only when RULL is
    opened (see Phase 6 for what push would need).
16. **Not deployed yet.** Production needs the owner's Supabase project and
    Vercel account (`SETUP.md` §2–3). The restore procedure was rehearsed
    locally as the database superuser; do one practice restore into a
    throwaway hosted project.
17. **Unindexed `created_by` columns** (who created a row) are left without
    indexes on purpose: they're never searched, and each index slows writes.


### Category order (`…20261231000100_category_order.sql`)

Categories → drag the grip (⋮⋮) on a row, or focus it and use ↑/↓, to change the
order. Expense and income lists are ordered separately; pickers use the same
order. The new order is saved in one call to `reorder_categories(workspace, ids)`,
a `SECURITY INVOKER` function, so the normal RLS update policy decides what can
change (another user's ids are ignored; `anon` cannot call it). If the migration
has not been run yet, the app falls back to one update per row. The icon picker
offers a separate, grouped icon set for income and for expense categories; icon
names stored in the database are never removed.

### Transaction time (`…20270101000100_transaction_time.sql`)

Adds a nullable `transactions.time_of_day`. New transactions default to the
current time (editable, can be cleared); older rows and payments recorded from
Recurring have none. Lists sort by date, then time, then when the row was
created. Until the migration is run, the app sorts and saves without the time
(it detects the missing column), so nothing breaks.
