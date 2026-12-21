# LUMA — Setup, Deployment & Operations

Everything you need to run LUMA locally, create the production backend,
deploy to Vercel, and keep the data safe.

> **Two keys, two rules.**
> The **publishable** (anon) key goes in the app — it's safe in the browser.
> The **secret / service_role** key never goes in the app, in any `VITE_`
> variable, in Git, or in Vercel. LUMA refuses to start if it detects one.

---

## 1. Local development

Requirements: Node 20+, Docker (for the local Supabase stack).

```bash
npm install
npx supabase start          # local Postgres + Auth + Storage (first run downloads images)
npx supabase status         # shows API URL and Publishable key
cp .env.example .env.local  # then paste the local API URL + Publishable key
npm run dev                 # http://localhost:5173
```

Create local users (sign-up is disabled, like production):

* Open the local mail catcher/Studio from `npx supabase status`, **or** use the
  Auth admin API with the local secret key — see `scripts/verify-isolation.mjs`
  for an example.

Useful scripts:

| Command | What it does |
| --- | --- |
| `npm run db:reset` | Rebuild the local database from `supabase/migrations` (destroys local data). |
| `npm run db:test` | Run the pgTAP security tests. |
| `npm run verify:isolation` | Real-API check that one user can't reach another's data. |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` after a schema change. |
| `npm test` | Unit tests. |
| `npm run build` | Typecheck + production build. |
| `npm run brand:assets` | Re-export icons/logo from `brand/source/` (needs Python 3 + Pillow + numpy). |

---

## 2. Create the production Supabase project

1. **Create a project** at supabase.com. Region: **Southeast Asia
   (Singapore)** is closest to Malaysia. Save the database password in a
   password manager.

2. **Apply the migrations** (from this repo on your computer):

   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push        # applies supabase/migrations/*.sql in order
   ```

   This also creates the private `receipts` Storage bucket (20 MB per file;
   photos and PDFs only) and its access rules. Nothing needs to be set up by
   hand in the dashboard. The free plan includes 1 GB of file storage, which
   is roughly 5,000–10,000 phone receipts.

   *Alternative:* open **SQL Editor** in the dashboard and run each file in
   `supabase/migrations/` in filename order. Don't edit a migration that has
   already been applied — add a new one.

3. **Authentication settings** (Dashboard → Authentication; names can move
   slightly between dashboard versions):
   * **Sign In / Providers → User Signups:** turn **off** "Allow new users to
     sign up". Keep the **Email** provider enabled.
   * **Email provider:** keep "Confirm email" on. Set minimum password length
     to **10** and password requirements to **lowercase, uppercase letters and
     digits** (matches the app).
   * **URL Configuration:**
     * Site URL: your Vercel production URL, e.g. `https://luma-xyz.vercel.app`
     * Redirect URLs: add `https://<your-domain>/update-password` and
       `http://localhost:5173/update-password`.
   * **SMTP (recommended):** Supabase's built-in email sender only sends a few
     emails per hour. Configure custom SMTP (e.g. Resend, Postmark, Brevo,
     Amazon SES) so password-reset emails arrive reliably.

4. **Create the two accounts** (Dashboard → Authentication → Users → *Add
   user* → *Create new user*):
   * Enter email + a strong temporary password, tick **Auto Confirm User**.
   * Do this for User A and User B.
   * The database automatically creates each person's profile and **private
     Personal workspace**.
   * Each person then signs in, sets their display name in **Settings →
     Profile**, and changes the temporary password in **Settings → Security**.

5. **User A creates the business workspace:** Settings → Workspaces → *Add
   business*. Only User A can see it.

6. **Get the API values** for the app: Dashboard → Project Settings → API
   Keys / Data API → **Project URL** and **Publishable key** (or the legacy
   `anon` key).

---

## 3. Deploy to Vercel

1. Push this repository to GitHub (already done if you're reading this there).
2. Vercel → **Add New → Project** → import the GitHub repo. The framework
   (Vite), build command and output directory are read from `vercel.json`.
3. **Environment Variables** (Project → Settings → Environment Variables),
   for *Production* and *Preview*:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | the publishable / anon key |

4. Deploy. If you change a variable later, **redeploy** — Vite bakes them into
   the build.
5. Put the final URL into Supabase *Site URL* and *Redirect URLs* (step 2.3).

`vercel.json` also sets security headers: a strict Content-Security-Policy
(scripts only from LUMA itself), no framing, HSTS, and camera allowed only for
LUMA (for receipt capture). If you edit the inline script in `index.html`,
`npm test` will tell you to update its CSP hash.

---

## 4. Install on iPhone

1. Open the Vercel URL in **Safari**.
2. Share button → **Add to Home Screen** → Add.
3. LUMA opens full-screen with its own icon. Updates install automatically;
   when a new version is ready, LUMA shows an **Update** button.

Password reset on iPhone: request the reset **from Safari** (not from the
installed app), because the email link opens in Safari and must match the
browser that asked for it. Then sign in again inside the app.

---

## 5. Backups & restore

Financial and tax records must not be lost. Recommended, in order:

1. **Supabase Pro plan** (when you start relying on LUMA): daily automated
   backups with 7-day retention, restorable from the dashboard; add the
   Point-in-Time Recovery add-on for minute-level restore. Free projects
   also pause after a week of inactivity.
2. **Your own monthly backup**, regardless of plan:

   ```bash
   # Uses the connection string from Dashboard → Connect (Session pooler).
   pg_dump "postgresql://postgres.<ref>:<db-password>@<host>:5432/postgres" \
     --schema=public --schema=private --no-owner --format=custom \
     --file="luma-$(date +%F).dump"
   ```

   Store the file encrypted (e.g. in an encrypted disk image or password
   manager attachment) — it contains all financial data.
3. **Receipts and documents:** database backups do **not** include Storage
   files. Back them up with the included script, from this repo on your
   computer:

   ```bash
   SUPABASE_URL=https://<ref>.supabase.co \
   SUPABASE_SECRET_KEY=<secret key: Project Settings → API keys> \
   npm run backup:receipts -- ~/LUMA-backups/receipts
   ```

   It downloads every original file, checks each against the SHA-256
   fingerprint recorded when it was uploaded, writes a `manifest.json`, and
   skips files already backed up, so re-running it monthly is quick. It only
   reads; it never changes anything in Supabase. The secret key bypasses all
   access rules: type it in your own terminal only, never save it in the
   repo, and keep the backup folder encrypted like the database dump.

**Restore.** Supabase's managed backups (Pro) restore the whole project,
including user accounts — that is the primary restore path. The manual dump
above is a last-resort copy of your data; restoring it into a fresh project
needs care because user IDs in `auth.users` must match the dumped workspaces.
A step-by-step restore procedure will be written **and rehearsed on a test
project** in Phase 6, rather than documented untested here.

---

## 6. Changing the database safely

* Every change is a new file in `supabase/migrations/` (`npx supabase
  migration new <name>`), tested locally with `npm run db:reset && npm run
  db:test`, then applied with `npx supabase db push`.
* Never run destructive SQL (drop/truncate/delete) on production without a
  fresh backup.
* Every new table that holds user data must: enable RLS, have policies using
  `private.is_workspace_member()` / `private.can_edit_workspace()` (or
  `user_id = auth.uid()` for personal tax data), and get pgTAP tests.
