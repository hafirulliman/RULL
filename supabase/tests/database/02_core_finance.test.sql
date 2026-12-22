-- =============================================================================
-- RULL · Core finance tests (pgTAP)
-- Financial correctness (balances, transfers, summaries, recurring) and
-- security (cross-user and cross-workspace isolation, viewer role).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(58);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@t.test', '{}'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@t.test', '{}');

create temporary table ctx (k text primary key, v uuid);
grant all on ctx to authenticated;
insert into ctx select 'a_ws', id from workspaces where owner_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
insert into ctx select 'b_ws', id from workspaces where owner_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
create function pg_temp.c(_k text) returns uuid language sql as $$ select v from ctx where k = _k $$;

-- Default categories ----------------------------------------------------------
select ok((select count(*) from categories where workspace_id = pg_temp.c('a_ws')) >= 15,
          'personal workspace gets default categories');
select is((select treatment::text from categories where workspace_id = pg_temp.c('a_ws') and name = 'From Business'),
          'excluded', 'personal "From Business" is excluded from income');

-- =============================================================================
-- As USER A
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);

insert into ctx select 'biz', (public.create_workspace('A Biz')).id;
select ok((select count(*) from categories where workspace_id = pg_temp.c('biz') and treatment = 'owner_drawing') = 1,
          'business workspace gets an Owner Drawings category');

insert into accounts (workspace_id, name, type, currency, opening_balance)
values (pg_temp.c('a_ws'), 'Maybank', 'bank', 'MYR', 1000.00);
insert into ctx select 'bank', id from accounts where name = 'Maybank';
insert into accounts (workspace_id, name, type, currency, opening_balance)
values (pg_temp.c('a_ws'), 'Cash', 'cash', 'MYR', 0);
insert into ctx select 'cash', id from accounts where name = 'Cash';
insert into accounts (workspace_id, name, type, currency, opening_balance)
values (pg_temp.c('a_ws'), 'Won wallet', 'ewallet', 'KRW', 0);
insert into ctx select 'krw', id from accounts where name = 'Won wallet';
insert into accounts (workspace_id, name, type, currency, opening_balance)
values (pg_temp.c('biz'), 'Biz bank', 'bank', 'MYR', 5000);
insert into ctx select 'bizbank', id from accounts where name = 'Biz bank';

insert into ctx select 'salary', id from categories where workspace_id = pg_temp.c('a_ws') and name = 'Salary';
insert into ctx select 'food', id from categories where workspace_id = pg_temp.c('a_ws') and name = 'Food & Drinks';
insert into ctx select 'frombiz', id from categories where workspace_id = pg_temp.c('a_ws') and name = 'From Business';
insert into ctx select 'drawings', id from categories where workspace_id = pg_temp.c('biz') and name = 'Owner Drawings';
insert into ctx select 'sales', id from categories where workspace_id = pg_temp.c('biz') and name = 'Sales';
insert into ctx select 'rent', id from categories where workspace_id = pg_temp.c('biz') and name = 'Rent';

-- Transactions --------------------------------------------------------------
select lives_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'income', pg_temp.c('bank'), pg_temp.c('salary'), 5000.00, 'USD', '2026-11-25', 'Salary')
$$, 'A records income');
select is((select currency::text from transactions where description = 'Salary'), 'MYR',
          'currency comes from the account, not the client');

insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), pg_temp.c('food'), 12.30, 'MYR', '2026-11-26', 'Lunch'),
       (pg_temp.c('a_ws'), 'expense', pg_temp.c('cash'), pg_temp.c('food'), 7.70, 'MYR', '2026-11-27', 'Kopi');

select lives_ok($$
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'transfer', pg_temp.c('bank'), pg_temp.c('cash'), 200, 'MYR', '2026-11-28', 'ATM')
$$, 'A records a same-currency transfer');
select is((select transfer_amount from transactions where description = 'ATM'), 200.0000::numeric,
          'same-currency transfer: received amount = sent amount');

select throws_ok($$
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'transfer', pg_temp.c('bank'), pg_temp.c('krw'), 100, 'MYR', '2026-11-28', 'FX')
$$, '23514', null, 'cross-currency transfer requires the received amount');
select lives_ok($$
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, transfer_amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'transfer', pg_temp.c('bank'), pg_temp.c('krw'), 100, 31000, 'MYR', '2026-11-29', 'FX')
$$, 'cross-currency transfer with both amounts entered');

select throws_ok($$
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'transfer', pg_temp.c('bank'), pg_temp.c('bank'), 5, 'MYR', '2026-11-28', 'self')
$$, '23514', null, 'transfer to the same account is rejected');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), pg_temp.c('salary'), 5, 'MYR', '2026-11-28', 'wrong')
$$, '23514', null, 'expense with an income category is rejected');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), pg_temp.c('food'), -5, 'MYR', '2026-11-28', 'neg')
$$, '23514', null, 'negative amount is rejected');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), pg_temp.c('food'), 0, 'MYR', '2026-11-28', 'zero')
$$, '23514', null, 'zero amount is rejected');

-- Cross-workspace references are impossible (composite FKs).
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bizbank'), pg_temp.c('food'), 1, 'MYR', '2026-11-28', 'x')
$$, '23503', null, 'personal transaction cannot use a business account');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('biz'), 'expense', pg_temp.c('bizbank'), pg_temp.c('food'), 1, 'MYR', '2026-11-28', 'x')
$$, '23503', null, 'business transaction cannot use a personal category');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, currency, date, description)
  values (pg_temp.c('biz'), 'transfer', pg_temp.c('bizbank'), pg_temp.c('bank'), 1, 'MYR', '2026-11-28', 'x')
$$, '23503', null, 'transfer cannot cross workspaces');

-- Balances ------------------------------------------------------------------
-- bank: 1000 + 5000 - 12.30 - 200 - 100 = 5687.70 ; cash: -7.70 + 200 = 192.30 ; krw: 31000
select is((select balance from account_balances where account_id = pg_temp.c('bank')), 5687.7000::numeric,
          'bank balance = opening + income - expense - transfers out');
select is((select balance from account_balances where account_id = pg_temp.c('cash')), 192.3000::numeric,
          'cash balance includes transfer in');
select is((select balance from account_balances where account_id = pg_temp.c('krw')), 31000.0000::numeric,
          'KRW wallet receives the entered KRW amount');

-- Summaries: transfers never counted ----------------------------------------
select is((select income from period_summary(pg_temp.c('a_ws'), '2026-11-01', '2026-11-30') where currency = 'MYR'),
          5000.0000::numeric, 'income excludes transfers');
select is((select expense from period_summary(pg_temp.c('a_ws'), '2026-11-01', '2026-11-30') where currency = 'MYR'),
          20.0000::numeric, 'expenses exclude transfers');
select is((select net from period_summary(pg_temp.c('a_ws'), '2026-11-01', '2026-11-30') where currency = 'MYR'),
          4980.0000::numeric, 'net savings');
select is((select count(*)::int from period_summary(pg_temp.c('a_ws'), '2026-11-01', '2026-11-30') where currency = 'KRW'),
          0, 'KRW transfer creates no KRW income');

-- Owner drawings: not a business expense, not personal income ---------------
insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
values (pg_temp.c('biz'), 'income', pg_temp.c('bizbank'), pg_temp.c('sales'), 3000, 'MYR', '2026-11-10', 'Sale'),
       (pg_temp.c('biz'), 'expense', pg_temp.c('bizbank'), pg_temp.c('rent'), 800, 'MYR', '2026-11-11', 'Rent'),
       (pg_temp.c('biz'), 'expense', pg_temp.c('bizbank'), pg_temp.c('drawings'), 1000, 'MYR', '2026-11-12', 'Drawings'),
       (pg_temp.c('a_ws'), 'income', pg_temp.c('bank'), pg_temp.c('frombiz'), 1000, 'MYR', '2026-11-12', 'From biz');

select is((select expense from period_summary(pg_temp.c('biz'), '2026-11-01', '2026-11-30')), 800.0000::numeric,
          'owner drawings are not a business expense');
select is((select owner_drawings from period_summary(pg_temp.c('biz'), '2026-11-01', '2026-11-30')), 1000.0000::numeric,
          'owner drawings reported separately');
select is((select net from period_summary(pg_temp.c('biz'), '2026-11-01', '2026-11-30')), 2200.0000::numeric,
          'business profit = sales - rent');
select is((select income from period_summary(pg_temp.c('a_ws'), '2026-11-01', '2026-11-30') where currency = 'MYR'),
          5000.0000::numeric, 'money received from the business is not personal income');
select is((select balance from account_balances where account_id = pg_temp.c('bizbank')), 6200.0000::numeric,
          'drawings still reduce the business bank balance');

select is((select total from category_totals(pg_temp.c('a_ws'), '2026-11-01', '2026-11-30', 'expense') where name = 'Food & Drinks'),
          20.0000::numeric, 'category totals');
select is((select expense from monthly_totals(pg_temp.c('biz'), '2026-01-01', '2026-12-31') where month = '2026-11-01'),
          800.0000::numeric, 'monthly totals exclude drawings');

-- Account currency locked once used; delete restricted; archive blocks new txns
select throws_ok($$ update accounts set currency = 'SGD' where id = pg_temp.c('bank') $$, '23514', null,
                 'account currency cannot change after use');
select throws_ok($$ delete from accounts where id = pg_temp.c('bank') $$, '23503', null,
                 'account with history cannot be deleted');
update accounts set archived_at = now() where id = pg_temp.c('cash');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'expense', pg_temp.c('cash'), pg_temp.c('food'), 1, 'MYR', '2026-11-28', 'x')
$$, '23514', 'this account is archived', 'archived account accepts no new transactions');
select is((select balance from account_balances where account_id = pg_temp.c('cash')), 192.3000::numeric,
          'archived account keeps its history and balance');
update accounts set archived_at = null where id = pg_temp.c('cash');

-- Budgets ---------------------------------------------------------------------
insert into budgets (workspace_id, category_id, amount) values (pg_temp.c('a_ws'), pg_temp.c('food'), 15);
insert into budgets (workspace_id, category_id, amount) values (pg_temp.c('a_ws'), null, 1000);
select throws_ok($$ insert into budgets (workspace_id, category_id, amount) values (pg_temp.c('a_ws'), null, 5) $$,
                 '23505', null, 'only one total budget per workspace');
select throws_ok($$ insert into budgets (workspace_id, category_id, amount) values (pg_temp.c('a_ws'), pg_temp.c('salary'), 5) $$,
                 '23514', null, 'budgets only for expense categories');
select is((select spent from budget_progress(pg_temp.c('a_ws'), '2026-11-15') where category_id = pg_temp.c('food')),
          20.0000::numeric, 'budget spent for category');
select is((select remaining from budget_progress(pg_temp.c('a_ws'), '2026-11-15') where category_id = pg_temp.c('food')),
          -5.0000::numeric, 'overspent budget has negative remaining');
select is((select spent from budget_progress(pg_temp.c('a_ws'), '2026-11-15') where category_id is null),
          20.0000::numeric, 'total budget counts all normal expenses, not transfers');

-- Recurring -------------------------------------------------------------------
insert into recurring_transactions (workspace_id, type, account_id, category_id, amount, description, frequency, start_date)
values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), pg_temp.c('food'), 50, 'Month-end bill', 'monthly', '2026-01-31');
insert into ctx select 'rec', id from recurring_transactions where description = 'Month-end bill';

select is((select next_due_date from recurring_transactions where id = pg_temp.c('rec')), '2026-01-31'::date,
          'first due date is the start date');
select is(post_recurring(pg_temp.c('rec'), '2026-04-30'), 4, 'posting through April creates 4 occurrences');
select is(array(select date from transactions where recurring_id = pg_temp.c('rec') order by date),
          array['2026-01-31','2026-02-28','2026-03-31','2026-04-30']::date[],
          'month-end schedule does not drift (Feb 28 then back to 31)');
select is(post_recurring(pg_temp.c('rec'), '2026-04-30'), 0, 'posting again creates no duplicates');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description, recurring_id, occurrence_date)
  values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), pg_temp.c('food'), 50, 'MYR', '2026-03-31', 'dup', pg_temp.c('rec'), '2026-03-31')
$$, '23505', null, 'the same occurrence can never be inserted twice');
select is(skip_recurring(pg_temp.c('rec')), '2026-06-30'::date, 'skip moves to the following occurrence');

-- Tags ------------------------------------------------------------------------
select lives_ok($$ select set_transaction_tags((select id from transactions where description = 'Lunch'), array['Work', ' work ', 'Trip']) $$,
                'tags set by name (case-insensitive de-duplication)');
select is((select count(*)::int from transaction_tags where transaction_id = (select id from transactions where description = 'Lunch')),
          2, 'duplicate tag names collapse to one');
select lives_ok($$ select set_transaction_tags((select id from transactions where description = 'Lunch'), array['Trip']) $$,
                'tags replaced');
select is((select array_agg(g.name) from transaction_tags tt join tags g on g.id = tt.tag_id
           where tt.transaction_id = (select id from transactions where description = 'Lunch')),
          array['Trip'], 'replacement removes old tags');

-- =============================================================================
-- As USER B: try to reach A's finance data
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);

select is((select count(*)::int from transactions), 0, 'B sees none of A''s transactions');
select is((select count(*)::int from account_balances where account_id = pg_temp.c('bank')), 0,
          'B cannot read A''s balances');
select is((select count(*)::int from period_summary(pg_temp.c('a_ws'), '2000-01-01', '2100-01-01')), 0,
          'B gets an empty summary for A''s workspace');
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), pg_temp.c('food'), 1, 'MYR', '2026-11-28', 'x')
$$, '23503', 'account not found', 'B cannot write into A''s workspace (A''s account is invisible to B)');
insert into accounts (workspace_id, name, type, currency) values (pg_temp.c('b_ws'), 'B bank', 'bank', 'MYR');
insert into ctx select 'bbank', id from accounts where name = 'B bank';
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, amount, currency, date, description)
  values (pg_temp.c('a_ws'), 'income', pg_temp.c('bbank'), 1, 'MYR', '2026-11-28', 'x')
$$, '42501', null, 'B cannot insert into A''s workspace even with a valid own account (RLS)');
select throws_ok($$ select post_recurring(pg_temp.c('rec')) $$, 'P0002', null,
                 'B cannot post A''s recurring transaction (not visible)');

-- Viewer role: read-only (test fixture added as postgres, rolled back).
reset role;
insert into workspace_members (workspace_id, user_id, role)
values (pg_temp.c('biz'), 'bbbbbbbb-0000-0000-0000-00000000000b', 'viewer');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select throws_ok($$
  insert into transactions (workspace_id, type, account_id, category_id, amount, currency, date, description)
  values (pg_temp.c('biz'), 'expense', pg_temp.c('bizbank'), pg_temp.c('rent'), 1, 'MYR', '2026-11-28', 'x')
$$, '42501', null, 'a viewer cannot create transactions');

-- Deleting a whole workspace (as the database owner, e.g. during account
-- closure) removes its finance data cleanly despite the restrict foreign keys.
reset role;
select lives_ok($$ delete from workspaces where id = pg_temp.c('biz') $$,
                'a workspace with accounts, transactions and budgets can be deleted');
select is((select count(*)::int from transactions where workspace_id = pg_temp.c('biz')), 0,
          'its transactions are removed with it');

select * from finish();
rollback;
