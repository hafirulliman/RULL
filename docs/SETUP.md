# RULL — Setup, Deployment & Operations

Everything you need to run RULL locally, create the production backend,
deploy to Vercel, and keep the data safe.

> **Two keys, two rules.**
> The **publishable** (anon) key goes in the app — it's safe in the browser.
> The **secret / service_role** key never goes in the app, in any `VITE_`
> variable, in Git, or in Vercel. RULL refuses to start if it detects one.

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
| `npm run lint` | Lint (bugs, accessibility, React rules). |
| `npm run backup:receipts` / `restore:receipts` | Copy receipt files out of / back into Storage (section 5). |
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
     * Site URL: your Vercel production URL, e.g. `https://rull-xyz.vercel.app`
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
(scripts only from RULL itself), no framing, HSTS, and camera allowed only for
RULL (for receipt capture). If you edit the inline script in `index.html`,
`npm test` will tell you to update its CSP hash.

---

## 4. Install on iPhone

1. Open the Vercel URL in **Safari**.
2. Share button → **Add to Home Screen** → Add.
3. RULL opens full-screen with its own icon. Updates install automatically;
   when a new version is ready, RULL shows an **Update** button.

Password reset on iPhone: request the reset **from Safari** (not from the
installed app), because the email link opens in Safari and must match the
browser that asked for it. Then sign in again inside the app.

---

## 5. Backups & restore

Financial and tax records must not be lost. Recommended, in order:

1. **Supabase Pro plan** (when you start relying on RULL): daily automated
   backups with 7-day retention, restorable from the dashboard; add the
   Point-in-Time Recovery add-on for minute-level restore. Free projects
   also pause after a week of inactivity.
2. **Your own monthly backup**, regardless of plan. On your computer (needs
   Docker running, because the Supabase CLI runs `pg_dump` in a container):

   ```bash
   # Connection string: Dashboard → Connect → Session pooler (put in your DB password).
   npx supabase db dump --db-url "postgresql://postgres.<ref>:<db-password>@<host>:5432/postgres" \
     --data-only --use-copy --schema auth,public -f "rull-data-$(date +%F).sql"
   ```

   This saves every row of your data **and the sign-in accounts** (`auth`
   schema, including password hashes), but not the table structure, which is
   rebuilt from `supabase/migrations`. Store the file encrypted (e.g. in an
   encrypted disk image or password-manager attachment): it contains all
   financial data.
3. **Receipts and documents:** database backups do **not** include Storage
   files. Back them up with the included script, from this repo on your
   computer:

   ```bash
   SUPABASE_URL=https://<ref>.supabase.co \
   SUPABASE_SECRET_KEY=<secret key: Project Settings → API keys> \
   npm run backup:receipts -- ~/RULL-backups/receipts
   ```

   It downloads every original file, checks each against the SHA-256
   fingerprint recorded when it was uploaded, writes a `manifest.json`, and
   skips files already backed up, so re-running it monthly is quick. It only
   reads; it never changes anything in Supabase. The secret key bypasses all
   access rules: type it in your own terminal only, never save it in the
   repo, and keep the backup folder encrypted like the database dump.

### Restore

**First choice:** Supabase's managed backups (Pro plan) restore the whole
project, files included, from the dashboard.

**From your own backup** (database file + receipts folder), into a **new,
empty** Supabase project. This procedure was rehearsed three times on the
local stack, with an identical result each time. That means every table's row
count matched, users could sign in with their old passwords, receipts
downloaded and matched their fingerprints, and the second user still saw
nothing of the first user's data:

1. Create the new project and redo the Authentication settings (section 2,
   steps 1 and 3). **Don't** create users: they come from the backup.
2. Build the tables from this repo:
   `npx supabase link --project-ref <new-ref>` then `npx supabase db push`.
3. Load the data, all or nothing (`--single-transaction`: if anything fails,
   nothing is changed and you can simply retry):

   ```bash
   psql "<new project's Session pooler connection string>" --single-transaction -v ON_ERROR_STOP=1 \
     -c "set session_replication_role = replica" \
     -c "delete from public.tax_rule_sets" \
     -f rull-data-YYYY-MM-DD.sql
   ```

   * `session_replication_role = replica` loads rows exactly as they were,
     without re-running the automatic actions (e.g. "create a personal
     workspace for a new user") that would otherwise create duplicates.
     It is the same switch Supabase's own backup-and-restore guide uses; it
     lasts only for this command.
   * `delete from public.tax_rule_sets` removes the copies of the tax rules
     that step 2 created, so the backup's copies (with the IDs your tax
     years point to) are loaded instead. Skipping this makes step 3 fail
     with a duplicate-key error rather than load bad data.
4. Put the receipt files back (only files the restored database lists are
   uploaded, each checked against its recorded fingerprint, nothing is
   overwritten):

   ```bash
   SUPABASE_URL=https://<new-ref>.supabase.co \
   SUPABASE_SECRET_KEY=<new project's secret key> \
   npm run restore:receipts -- ~/RULL-backups/receipts
   ```

5. Point Vercel at the new project (`VITE_SUPABASE_URL`,
   `VITE_SUPABASE_PUBLISHABLE_KEY`), redeploy, update the Site URL and
   Redirect URLs in the new project, then run the smoke test in section 7.
   Everyone must sign in again.

Do a practice restore into a throwaway free project once, before you need
it for real. The local rehearsal ran as the database superuser. A hosted
project runs as `postgres`, and this is where you'd find out if anything
differs there.

---

## 6. Changing the database safely

* Every change is a new file in `supabase/migrations/` (`npx supabase
  migration new <name>`), tested locally with `npm run db:reset && npm run
  db:test`, then applied with `npx supabase db push`.
* Never run destructive SQL (drop/truncate/delete) on production without a
  fresh backup.
* Every new table that holds user data must: enable RLS, have policies of the
  form `workspace_id in (select private.member_workspace_ids())` for reading
  and `workspace_id in (select private.editable_workspace_ids())` for writing
  (or `user_id = (select auth.uid())` for personal tax data), and get pgTAP
  tests. Write them exactly like that: the `(select …)` wrapper makes Postgres
  work out your workspaces once per query instead of once per row (on 50,000
  transactions: 25 ms instead of 1.4 s).
* `supabase/tests/database/06_security_guards.test.sql` fails automatically if
  a new table has RLS off or no policies, if anything is granted to signed-out
  visitors, if a function doesn't pin its `search_path`, if a view bypasses
  RLS, or if a bucket is public. Don't weaken it to make a change pass.

---

## 7. After every production deploy: smoke test (5 minutes)

On your phone, in the installed app (or Safari):

1. Sign in as User A. The dashboard loads, no error banner.
2. Switch to the Business workspace and back; numbers change accordingly.
3. Add a small test expense, check it appears, then delete it.
4. Open Receipts and view an existing receipt (proves Storage + signed links).
5. Reports → export a CSV for this month (proves exports).
6. Tap the bell: reminders load (an empty list is fine).
7. Sign out. Sign in as User B: only B's Personal workspace exists and the
   workspace switcher shows nothing of A's.

If an update doesn't appear in the installed app, close it fully and reopen;
when the **Update** button shows, tap it.

## 8. Real-iPhone checklist (once, before relying on RULL)

Automated tests emulate iPhone sizes in Chromium, which is not the same as
Safari on a real iPhone. Check these by hand once on each of your phones:

- [ ] Add to Home Screen shows the orange RULL icon and name; launching shows
      the splash screen (not a white flash), with no Safari address bar.
- [ ] The top bar sits below the notch/Dynamic Island; the bottom tab bar sits
      above the home indicator; nothing is hidden behind either.
- [ ] Tapping an amount field opens the number keypad and the page does not
      zoom in.
- [ ] Add receipt → **Take photo** opens the camera; the photo uploads and its
      preview shows. Also try a PDF from Files.
- [ ] Rotate to landscape and back: no content cut off.
- [ ] Dark mode (Control Centre) switches RULL when Appearance is "System".
- [ ] Lock the phone for a few minutes, reopen RULL: still signed in, data
      refreshes.
- [ ] Turn on Airplane Mode and open RULL: it says "You're offline" (not a
      blank screen). Turn Airplane Mode off: RULL continues by itself.
- [ ] Settings → Security → change password works; password reset email
      link (opened in Safari) works.

## 9. Automatic checks (GitHub Actions)

`.github/workflows/ci.yml` runs on every push and pull request:

* **App:** typecheck, lint (`oxlint`), unit tests, production build, a scan
  that fails if a secret key ends up in the built app, and `npm audit` for
  shipped packages.
* **Database:** starts a throwaway Supabase inside GitHub's runner, applies
  every migration from scratch, runs all pgTAP tests and
  `npm run verify:isolation` (one user trying to reach another's data
  through the real API), and checks the generated TypeScript types match.

It uses no secrets and cannot reach your production project. A red ❌ on
GitHub means don't deploy that commit. Vercel deploys independently, so you
can also turn on Vercel's "wait for checks" option (Project → Settings →
Git → Ignored Build Step / Deployment Checks; names vary) to make it wait for
green.

