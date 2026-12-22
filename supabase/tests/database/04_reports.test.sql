-- =============================================================================
-- RULL · Reports & exchange rates tests (pgTAP)
-- Report figures must agree with the ledger: transfers never in profit,
-- treatments separated, cash flow reconciles to account balances.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(28);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@pgtap.test', '{}'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@pgtap.test', '{}');

create temporary table ctx (k text primary key, v uuid);
grant all on ctx to authenticated;
insert into ctx select 'a_ws', id from workspaces where owner_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
create function pg_temp.c(_k text) returns uuid language sql as $$ select v from ctx where k = _k $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);

insert into ctx select 'biz', (public.create_workspace('A Biz')).id;
insert into accounts (workspace_id, name, type, currency, opening_balance) values
  (pg_temp.c('biz'), 'Biz bank', 'bank', 'MYR', 5000),
  (pg_temp.c('biz'), 'Petty cash', 'cash', 'MYR', 0),
  (pg_temp.c('biz'), 'KRW card', 'bank', 'KRW', 0);
insert into ctx select 'bank', id from accounts where name = 'Biz bank';
insert into ctx select 'petty', id from accounts where name = 'Petty cash';
insert into ctx select 'krw', id from accounts where name = 'KRW card';
insert into ctx select c.name, c.id from categories c where c.workspace_id = pg_temp.c('biz')
  and c.name in ('Sales', 'Rent', 'Owner Drawings', 'Owner Contribution', 'Marketing');

-- November (before the report period)
insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description) values
  (pg_temp.c('biz'), 'income',  pg_temp.c('bank'), pg_temp.c('Sales'), 1000, 'X', '2026-11-15', 'Nov sale'),
  (pg_temp.c('biz'), 'expense', pg_temp.c('bank'), pg_temp.c('Rent'),   800, 'X', '2026-11-30', 'Nov rent');
-- December
insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description) values
  (pg_temp.c('biz'), 'income',  pg_temp.c('bank'), pg_temp.c('Sales'),              3000,   'X', '2026-12-02', 'Sale 1'),
  (pg_temp.c('biz'), 'income',  pg_temp.c('bank'), pg_temp.c('Sales'),               250.55, 'X', '2026-12-03', 'Sale 2'),
  (pg_temp.c('biz'), 'expense', pg_temp.c('bank'), pg_temp.c('Rent'),                800,   'X', '2026-12-01', 'Dec rent'),
  (pg_temp.c('biz'), 'expense', pg_temp.c('petty'), pg_temp.c('Marketing'),           99.45, 'X', '2026-12-05', 'Flyers'),
  (pg_temp.c('biz'), 'expense', pg_temp.c('bank'), pg_temp.c('Owner Drawings'),     1000,   'X', '2026-12-10', 'Drawing'),
  (pg_temp.c('biz'), 'income',  pg_temp.c('bank'), pg_temp.c('Owner Contribution'),  500,   'X', '2026-12-11', 'Top-up'),
  (pg_temp.c('biz'), 'expense', pg_temp.c('krw'),  null,                           50000,   'X', '2026-12-12', 'Seoul supplier');
insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, transfer_amount, currency, date, description) values
  (pg_temp.c('biz'), 'transfer', pg_temp.c('bank'), pg_temp.c('petty'), 200, null,   'X', '2026-12-04', 'Float'),
  (pg_temp.c('biz'), 'transfer', pg_temp.c('bank'), pg_temp.c('krw'),    300, 90000, 'X', '2026-12-06', 'To KRW');

-- report_lines ---------------------------------------------------------------
create temporary table lines as select * from report_lines(pg_temp.c('biz'), '2026-12-01', '2026-12-31');
select is((select total from lines where name = 'Sales'), 3250.55::numeric, 'sales total for December only');
select is((select transaction_count from lines where name = 'Sales'), 2::bigint, 'sales count');
select is((select total from lines where treatment = 'owner_drawing'), 1000::numeric, 'drawings reported as their own line');
select is((select type::text from lines where treatment = 'owner_drawing'), 'expense', 'drawings keep their type');
select is((select total from lines where treatment = 'owner_contribution'), 500::numeric, 'contribution reported as its own line');
select is((select sum(total) from lines where type = 'income' and treatment = 'normal' and currency = 'MYR')
          - (select sum(total) from lines where type = 'expense' and treatment = 'normal' and currency = 'MYR'),
          2351.10::numeric, 'profit = 3250.55 − (800 + 99.45); drawings and contributions excluded');
select is((select count(*)::int from lines where name in ('Float', 'To KRW')), 0, 'no transfer lines');
select is((select name || ':' || currency || ':' || total from lines where currency = 'KRW'), 'Uncategorised:KRW:50000.0000',
          'other currencies stay separate (never converted), uncategorised named');
select is((select profit from (
  select sum(total) filter (where type = 'income' and treatment = 'normal')
       - sum(total) filter (where type = 'expense' and treatment = 'normal') as profit
  from lines where currency = 'MYR') x),
  (select net from period_summary(pg_temp.c('biz'), '2026-12-01', '2026-12-31') where currency = 'MYR'),
  'report profit agrees with the dashboard summary');

-- report_account_activity ----------------------------------------------------
create temporary table act as select * from report_account_activity(pg_temp.c('biz'), '2026-12-01', '2026-12-31');
select is((select opening from act where name = 'Biz bank'), 5200::numeric, 'opening = 5000 + Nov sale 1000 − Nov rent 800');
select is((select money_in || '|' || money_out from act where name = 'Biz bank'), '3750.5500|1800.0000',
          'bank money in/out include owner contribution and drawings (cash really moved)');
select is((select transfers_out from act where name = 'Biz bank'), 500::numeric, 'bank transfers out 200 + 300');
select is((select transfers_in from act where name = 'KRW card'), 90000::numeric, 'cross-currency transfer arrives as the received amount');
select is((select closing from act where name = 'Petty cash'), 100.55::numeric, 'petty: 0 + 200 in − 99.45');
select is((select closing from act where name = 'Biz bank'), 6650.55::numeric, 'bank closing = 5200 + 3750.55 − 1800 − 500');
select is((select string_agg(a.name, ',' order by a.name) from act a join account_balances b on b.account_id = a.account_id where a.closing <> b.balance),
          null, 'closing balances reconcile with account balances');
select is((select closing from act where name = 'KRW card'), 40000::numeric, 'KRW card 90000 − 50000');
create temporary table act_nov as select * from report_account_activity(pg_temp.c('biz'), '2026-11-01', '2026-11-30');
select is((select closing from act_nov where name = 'Biz bank'), (select opening from act where name = 'Biz bank'),
          'November closing = December opening');

-- exchange rates -------------------------------------------------------------
select lives_ok($$
  insert into exchange_rates (workspace_id, currency, rate, effective_date) values (pg_temp.c('biz'), 'KRW', 0.0032, '2026-12-01')
$$, 'owner can record an exchange rate');
select throws_ok($$
  insert into exchange_rates (workspace_id, currency, rate) values (pg_temp.c('biz'), 'MYR', 1)
$$, '23514', 'The base currency doesn''t need an exchange rate.', 'no rate for the base currency');
select throws_ok($$
  insert into exchange_rates (workspace_id, currency, rate) values (pg_temp.c('biz'), 'USD', 0)
$$, '23514', null, 'rate must be positive');
select throws_ok($$
  insert into exchange_rates (workspace_id, currency, rate, effective_date) values (pg_temp.c('biz'), 'KRW', 0.0033, '2026-12-01')
$$, '23505', null, 'one rate per currency per date');

-- export log -----------------------------------------------------------------
select lives_ok($$ select log_export(pg_temp.c('biz'), 'profit_loss', 'pdf', '2026-12-01', '2026-12-31') $$, 'member can log an export');
select throws_ok($$ select log_export(pg_temp.c('biz'), 'everything', 'exe', '2026-12-01', '2026-12-31') $$, '22023', null,
                 'unknown report/format refused');
reset role;
select is((select metadata ->> 'format' from activity_logs where action = 'report.exported' and workspace_id = pg_temp.c('biz')), 'pdf', 'export is audit-logged');
set local role authenticated;

-- As B -----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from report_lines(pg_temp.c('biz'), '2026-01-01', '2026-12-31')), 0, 'B gets no report lines for A''s business');
select is((select count(*)::int from report_account_activity(pg_temp.c('biz'), '2026-01-01', '2026-12-31')), 0, 'B gets no account activity');
select throws_ok($$ select log_export(pg_temp.c('biz'), 'profit_loss', 'pdf', '2026-12-01', '2026-12-31') $$, 'P0002', null,
                 'B cannot write to A''s activity log');

select * from finish();
rollback;
