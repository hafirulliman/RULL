# LUMA — Architecture & Implementation Plan

This document is the plan of record for LUMA. It explains *what* we are
building, *how* the pieces fit together, and *why* each decision was made.
It is updated as each phase lands.

---

## 1. Starting point

The repository was empty (no commits, no code, no deployment config), so LUMA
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
* Roles: `owner`, `admin`, `editor`, `viewer`. RLS helpers
  `private.is_workspace_member()` / `private.can_edit_workspace()` are used by
  every finance table's policies. Viewers will be read-only.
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

**Money:** `numeric(19,4)` (exact decimal; never floating point), always
stored with an ISO-4217 `currency` code. Amounts are stored **positive**; the
transaction type gives the direction. No automatic currency conversion — a
manual exchange rate is recorded explicitly if and when conversion is added.

### Phase 1 — built ✅ (`20261221000100_foundation.sql`)

| Table | Purpose |
| --- | --- |
| `profiles` | Display name, avatar path (1:1 with `auth.users`). |
| `workspaces` | `kind` (personal/business), `owner_id`, `base_currency`. Kind and owner immutable. One personal per user. |
| `workspace_members` | (workspace, user, role). Single source of truth for access. |
| `user_preferences` | Theme, last workspace, default currency, locale, notification settings. |
| `activity_logs` | Append-only audit trail; written only by server-side functions; never contains amounts. |

### Phase 2 — built ✅ (`20261221000200_core_finance.sql`)

| Table / object | Key columns / rules |
| --- | --- |
| `accounts` | workspace, name, `type` (cash, bank, savings, ewallet, credit_card, loan, investment, other), currency, **signed** `opening_balance` (negative = owed, e.g. a credit card), `opening_date`, `include_in_total`, `archived_at`. Currency is locked once the account has transactions. Delete is blocked while transactions exist: archive instead. |
| `categories` | workspace, name, `kind` (income/expense), icon, colour, **`report_treatment`** (`normal`, `owner_drawing`, `owner_contribution`, `excluded`), `archived_at`. Defaults seeded for every new workspace (business and personal sets differ). Kind is locked once used. |
| `transactions` | workspace, `type` (income/expense/transfer), `account_id`, `transfer_account_id`, `amount` (> 0), `currency` (**always copied from the account by a trigger**: the client can't choose it), `transfer_amount` (required when the two accounts' currencies differ; entered by the user, never converted), date, description, category (never on transfers; kind must match the type), notes, `recurring_id` + `occurrence_date`. |
| `tags`, `transaction_tags` | Free tags per workspace, de-duplicated case-insensitively (`set_transaction_tags` RPC, max 20). |
| `recurring_transactions` | Template + `frequency` (daily/weekly/monthly/yearly) × `interval_count`, start, optional end, `occurrences_done`, trigger-computed `next_due_date`, `paused`. |
| `budgets` | workspace, category (null = total spending), standing monthly `amount` in the base currency, `alert_percent`. Expense categories only. |
| `account_balances` (view) | opening balance + income − expenses − transfers out + transfers in (`transfer_amount` when currencies differ). `security_invoker`, so RLS applies. |
| `period_summary`, `monthly_totals`, `category_totals`, `budget_progress` | SQL functions (security invoker) that compute totals per currency from real rows. |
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
* **No currency conversion.** Totals are shown per currency. The dashboard
  headline uses the workspace's base currency and lists other currencies
  separately, clearly marked as not converted. A cross-currency transfer
  stores exactly what left one account and what arrived in the other.
* **Exact money maths everywhere.** Postgres `numeric` in the database; in the
  browser, sums use whole numbers of 1/10,000 units (BigInt), so
  0.10 + 0.20 is exactly 0.30. Amounts are sent to the API as text.
* **Recurring payments are recorded when you confirm them.** When a bill is
  due, LUMA shows it as due or overdue and you tap *Record* (or *Skip*).
  Nothing is posted behind your back, because real bills often vary. Dates
  never drift: the 31st becomes 30 Nov, 31 Dec, 28 Feb, 31 Mar. A unique
  index makes it impossible to record the same date twice, even from two
  devices at once.
* **Deferred:** split transactions (one payment across several categories)
  and user-entered exchange rates are not in Phase 2. Splits need careful
  report rules; exchange rates belong with combined reports in Phase 4.

### Phase 3 — documents (planned)

* Private Storage bucket `receipts`; object path
  `{workspace_id}/{yyyy}/{receipt_id}/{file_id}.{ext}`. Storage RLS checks
  membership of the workspace in the first path segment.
* `receipts` (workspace, merchant, date, total, notes), `receipt_files`
  (storage path, original filename, MIME type, size, SHA-256, width/height),
  `transaction_receipts` (many-to-many), `receipt_extractions` (OCR output,
  `status` pending/confirmed/rejected — never becomes a transaction without
  user confirmation), `documents` (other evidence files).
* Allowed types: JPEG, PNG, HEIC/HEIF, WebP, PDF; size limit enforced in the
  bucket config and in the UI. Images are compressed client-side for
  previews; **the original file is always kept** for tax evidence.
* Files are viewed through short-lived signed URLs.

### Phase 4 — reports (planned)

* SQL functions returning report datasets (income, expense, P&L, cash flow,
  balances, category breakdown, monthly/yearly) for a workspace + date range.
* CSV and XLSX generated in the browser from those datasets; PDF via a
  print-optimised report layout (or an Edge Function if needed).
* `financial_snapshots` (period close figures) and `export_jobs` (audit of
  exports) as needed.

### Phase 5 — Malaysian tax (planned)

Tax data belongs to a **person**, not a workspace, so tax tables are keyed by
`user_id` with RLS `user_id = auth.uid()` — never visible to the other user.

| Table | Purpose |
| --- | --- |
| `tax_rule_sets` | One row per Year of Assessment and version: progressive brackets, relief definitions and limits, rebates, `source_urls`, `verified_at`, `status` (`verified` / `needs_confirmation`). Read-only reference data, changed only by migration. |
| `tax_profiles` | Per user: residency status, links to their personal/business workspaces. |
| `tax_years` | Per user per YA: status (draft/estimated/filed). |
| `tax_income_records` | Employment, business (adjusted income), other income; source links. |
| `tax_relief_categories` | Relief catalogue per rule set. |
| `tax_relief_claims` | Amount, **user-confirmed eligibility flag**, linked receipts/documents. |
| `tax_payments` | PCB/MTD, zakat, instalments. |
| `tax_calculations` | Immutable snapshot: rule set id + inputs + every step of the calculation (gross → adjusted business income → aggregate → reliefs → chargeable → tax → rebates → PCB/zakat → balance). Historical results stay reproducible after rules change. |

Rules: no rate, relief limit or rebate goes into `tax_rule_sets` without an
official LHDN source. Anything unverifiable is stored as
`needs_confirmation` and the UI says so. Owner drawings from the business are
never treated as taxable income; business income comes from the business P&L
(adjusted income). LUMA is an organiser/estimator, not an LHDN filing system.

---

## 5. UI/UX plan

* **Mobile first.** Bottom tab bar (Home, Activity, Receipts, Reports, More)
  with safe-area padding; sheets slide up from the bottom for one-handed use.
  Desktop gets a sidebar with the workspace switcher at the top.
* **Design tokens** (`src/styles/index.css`): brand orange `#E45D29` (sampled
  from the official wordmark), white/soft-grey surfaces in light mode,
  charcoal surfaces in dark mode; same layout in both.
* Inter variable font with tabular figures for amounts.
* Every data view has loading (skeleton), empty, and error states; destructive
  actions use a confirmation dialog; feedback via toasts.
* Touch targets ≥44 px; inputs are 16 px on touch devices (prevents iOS zoom);
  reduced-motion respected; focus rings and dialog focus trapping for keyboard
  users.
* Modules not built yet show an honest "In development · Phase N" card — no
  sample numbers.

---

## 6. Development phases

| Phase | Scope | Status |
| --- | --- | --- |
| 1 Foundation | Architecture, design system, brand assets, responsive shell, auth, workspaces + switching, Supabase integration, RLS, tests | **Done** |
| 2 Core finance | Accounts, categories, transactions, transfers, recurring, dashboard, budgets | **Done** |
| 3 Documents | Receipt capture/upload, storage policies, attachments | Next |
| 4 Reports | Analytics, reports, PDF/CSV/XLSX export | Planned |
| 5 Tax | Verified LHDN rules, tax profiles, records, calculations | Planned |
| 6 Finalisation | iPhone testing, security review, performance, notifications, production deploy | Planned |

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
| UI flows (iPhone + desktop dark) | Playwright: first-run prompt → add accounts (incl. credit card owed) → add expense/income/transfer with tags → balances and dashboard totals cross-checked **against the database** (incl. 0.10 + 0.20) → search → edit keeps tags → delete → budgets over/left → recurring overdue → Record creates month-end dates → categories → chart, tooltip and table view → second user sees nothing | 31/31 pass |
| Phase 1 regression | Phase 1 Playwright suite re-run | 18/18 pass |
| Production build | Served with production CSP: dashboard chart (lazy-loaded), tooltips and all new pages, no violations | Pass |
| Unit tests | `npm test`: exact money maths, parsing, formatting, periods | 37/37 pass |

Bugs found by this testing and fixed before commit: the dashboard grid could
grow wider than an iPhone screen (pushing the tab bar off-screen); a
desktop-only button showed on mobile (class-merge order: `cn()` now uses
`tailwind-merge`); deleting a workspace with transactions was blocked by the
audit trigger.

---

## 8. Risks & open items

1. **Brand asset resolution.** The supplied icon is 440×440 px, so the 512 px
   PWA icon is upscaled and slightly soft. Please supply the icon at ≥1024 px
   (ideally SVG) and the wordmark as SVG/large PNG; re-run
   `npm run brand:assets`.
2. **Tax rules need research per YA** before Phase 5 — nothing will be
   guessed. Budget announcements can change rules for the coming YA.
3. **Supabase free tier** pauses inactive projects and has no automated
   backups you can restore from. See backup recommendations in `SETUP.md`.
4. **Auth email delivery.** Supabase's built-in email sender is heavily
   rate-limited and meant for testing; configure custom SMTP for reliable
   password-reset emails.
5. **iPhone PWA specifics.** Installed web apps have separate storage from
   Safari (password-reset links open in Safari — handled with a clear
   message). Web push requires iOS 16.4+ and an installed app. Camera capture
   uses the standard file input, which works in installed PWAs.
6. **Deleting a user** is deliberately blocked while they own workspaces
   (`on delete restrict`) so financial history can't vanish by accident.
7. **Offline** use is not a goal for v1; the app shell loads offline but data
   requires a connection.
