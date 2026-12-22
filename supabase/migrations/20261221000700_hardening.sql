-- RULL Phase 6: small hardening and performance fixes found by the audit.
--
-- 1. exchange_rates had two identical indexes on (workspace_id, currency,
--    effective_date): the unique constraint's own index already serves
--    "latest rate on or before a date" lookups (Postgres reads it backwards),
--    so the extra one only slowed down writes.

drop index if exists public.exchange_rates_lookup_idx;
