-- Transactions: an optional time of day next to the date (shown in Activity,
-- e.g. "2:30 PM"). Adds one nullable column; existing rows are not changed and
-- simply show no time. Covered by the existing RLS policies and grants.

alter table public.transactions
  add column if not exists time_of_day time without time zone;

comment on column public.transactions.time_of_day is
  'Local time the money moved (optional). Null for older rows and for payments recorded from Recurring.';
