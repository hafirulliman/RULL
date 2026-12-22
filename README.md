<p align="center">
  <img src="public/brand/rull-icon-256.png" width="88" alt="RULL icon" /><br/><br/>
  <img src="public/brand/rull-wordmark.png" height="36" alt="RULL" />
</p>

# RULL — Personal & Business Finance

A private, installable web app (PWA) for managing personal finances, a
business's finances, receipts, reports and Malaysian income-tax records.
Built for two users, each with a private personal workspace; the owner also
has a business workspace.

**Stack:** React · TypeScript · Vite · Tailwind CSS · TanStack Query ·
Supabase (Postgres, Auth, Storage, RLS) · Vercel.

## Status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 Foundation | Design system, branding, responsive shell, auth, workspaces, RLS | ✅ Done |
| 2 Core finance | Accounts, categories, transactions, transfers, recurring, budgets, dashboard | ✅ Done |
| 3 Documents | Receipt capture & storage | ✅ Done |
| 4 Reports | P&L, cash flow, monthly, ledger; PDF/Excel/CSV export | ✅ Done |
| 5 Tax | Malaysian income tax estimate (YA 2025 rules verified against LHDN) | ✅ Done |
| Training mode | Separate workspace of fake RM sample data for demos (Settings → Training mode) | ✅ Done |
| 6 Finalisation | Security & performance review, iPhone/PWA polish, in-app reminders, CI, backup/restore | ✅ Done. Production deploy is yours: see `docs/SETUP.md` |

## Quick start

```bash
npm install
npx supabase start            # local backend (Docker)
cp .env.example .env.local    # fill in values from `npx supabase status`
npm run dev
```

Production setup (Supabase project, creating the two accounts, Vercel,
backups): **[docs/SETUP.md](docs/SETUP.md)**.
Architecture, database plan and roadmap: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Security model in one paragraph

The browser only holds Supabase's publishable key. Every table has Row Level
Security: the database itself decides which rows a signed-in user can see, so
editing IDs in the browser or calling the API directly can't reach someone
else's data. Personal workspaces can never be shared (enforced by a database
trigger). Access is verified by pgTAP tests (`npm run db:test`) and a
real-API isolation check (`npm run verify:isolation`).

## Disclaimer

RULL helps organise records and estimate Malaysian income tax. It is not an
official LHDN filing system and does not give tax advice.
