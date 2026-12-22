#!/bin/bash
# Recreates the demo user + data in the LOCAL Supabase (never production).
# Needs: local Supabase running; API_URL and SECRET_KEY of the LOCAL stack in the environment.
set -euo pipefail
case "$API_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo "Refusing: API_URL is not local" >&2; exit 1;; esac
DB=supabase_db_luma
docker exec -i $DB psql -U postgres -qAt -c "delete from public.tax_years where user_id in (select id from auth.users where email in ('demo@rull.local','demo2@rull.local')); delete from public.workspaces where owner_id in (select id from auth.users where email in ('demo@rull.local','demo2@rull.local')); delete from auth.users where email in ('demo@rull.local','demo2@rull.local');"
curl -s -o /dev/null -w "create user: %{http_code}\n" -X POST "$API_URL/auth/v1/admin/users" -H "apikey: $SECRET_KEY" -H "Authorization: Bearer $SECRET_KEY" -H "Content-Type: application/json" \
  -d '{"email":"demo@rull.local","password":"RullDemo2026","email_confirm":true,"user_metadata":{"display_name":"Hafirull"}}'
docker exec -i $DB psql -U postgres -q < "$(dirname "$0")/demo-seed.sql"
# The second demo user (the wife), personal workspace only.
curl -s -o /dev/null -w "create user 2: %{http_code}\n" -X POST "$API_URL/auth/v1/admin/users" -H "apikey: $SECRET_KEY" -H "Authorization: Bearer $SECRET_KEY" -H "Content-Type: application/json" \
  -d '{"email":"demo2@rull.local","password":"RullDemo2026","email_confirm":true,"user_metadata":{"display_name":"Atiqah"}}'
docker exec -i $DB psql -U postgres -q < "$(dirname "$0")/demo-seed-wife.sql"
