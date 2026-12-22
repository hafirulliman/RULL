-- =============================================================================
-- RULL · Tax tests (pgTAP)
-- Tax records are private to one person; rule sets are read-only reference
-- data; a filed year is read-only; only verified rules can be pinned.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@pgtap.test', '{}'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@pgtap.test', '{}');

create temporary table ctx (k text primary key, v uuid);
grant all on ctx to authenticated;
insert into ctx select 'a_ws', id from workspaces where owner_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
insert into ctx select 'b_ws', id from workspaces where owner_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
create function pg_temp.c(_k text) returns uuid language sql as $$ select v from ctx where k = _k $$;

-- Rule sets are written by migrations (here: as the database owner).
insert into tax_rule_sets (year_of_assessment, version, status, definition) values (2099, 1, 'draft', '{"x":1}');
insert into ctx select 'draft', id from tax_rule_sets where year_of_assessment = 2099 and version = 1;
insert into tax_rule_sets (year_of_assessment, version, status, definition, sources, verified_on)
  values (2099, 2, 'verified', '{"x":1}', '[{"title":"t","url":"https://example.test","accessed":"2026-12-21"}]', '2026-12-21');
insert into ctx select 'verified', id from tax_rule_sets where year_of_assessment = 2099 and version = 2;
insert into tax_rule_sets (year_of_assessment, version, status, definition, sources, verified_on)
  values (2098, 1, 'verified', '{"x":1}', '[{"title":"t","url":"https://example.test","accessed":"2026-12-21"}]', '2026-12-21');
insert into ctx select 'other_ya', id from tax_rule_sets where year_of_assessment = 2098;
select throws_ok($$ insert into tax_rule_sets (year_of_assessment, status, definition) values (2097, 'verified', '{}') $$,
                 '23514', null, 'a rule set can''t be verified without sources and a date');

-- ---------------------------------------------------------------------------- A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);
insert into ctx select 'biz', (public.create_workspace('A Biz')).id;

select lives_ok($$ insert into tax_years (year_of_assessment) values (2099) $$, 'A can start a Year of Assessment');
insert into ctx select 'year', id from tax_years where year_of_assessment = 2099;
select is((select user_id from tax_years where id = pg_temp.c('year')), 'aaaaaaaa-0000-0000-0000-00000000000a'::uuid, 'owner is set from the session');
select throws_ok($$ insert into tax_years (year_of_assessment) values (2099) $$, '23505', null, 'one record per person per YA');

select lives_ok($$ insert into tax_income_items (tax_year_id, kind, description, amount) values (pg_temp.c('year'), 'employment', 'Employer', 60000) $$, 'A adds income');
select lives_ok($$ insert into tax_income_items (tax_year_id, kind, description, amount, source_workspace_id, source_from, source_to)
                   values (pg_temp.c('year'), 'business', 'A Biz', 12000, pg_temp.c('biz'), '2099-01-01', '2099-12-31') $$, 'A cites their own business');
select throws_ok($$ insert into tax_income_items (tax_year_id, kind, description, amount, source_workspace_id) values (pg_temp.c('year'), 'business', 'x', 1, pg_temp.c('b_ws')) $$,
                 '42501', null, 'A cannot cite someone else''s workspace');
select lives_ok($$ insert into tax_relief_claims (tax_year_id, relief_code, amount, confirmed) values (pg_temp.c('year'), 'medical', 500, true) $$, 'A adds a claim');
insert into ctx select 'claim', id from tax_relief_claims where relief_code = 'medical';
select throws_ok($$ insert into tax_relief_claims (tax_year_id, relief_code, amount) values (pg_temp.c('year'), 'Bad Code!', 1) $$, '23514', null, 'relief codes are validated');
select lives_ok($$ insert into tax_payments (tax_year_id, kind, amount) values (pg_temp.c('year'), 'pcb', 3000), (pg_temp.c('year'), 'zakat', 200) $$, 'A adds PCB and zakat');
select throws_ok($$ insert into tax_payments (tax_year_id, kind, amount) values (pg_temp.c('year'), 'pcb', 0) $$, '23514', null, 'payments must be positive');

-- Evidence links
insert into documents (workspace_id, title) values (pg_temp.c('a_ws'), 'Clinic receipt');
insert into ctx select 'doc', id from documents where title = 'Clinic receipt';
select lives_ok($$ insert into tax_claim_documents (claim_id, document_id, workspace_id) values (pg_temp.c('claim'), pg_temp.c('doc'), pg_temp.c('a_ws')) $$, 'A links their own receipt as evidence');

-- Rule sets: readable, not writable; only verified + same YA can be pinned
select ok((select count(*) from tax_rule_sets where year_of_assessment in (2098, 2099)) = 3, 'rule sets are readable');
select throws_ok($$ insert into tax_rule_sets (year_of_assessment, status, definition) values (2096, 'draft', '{}') $$, '42501', null, 'users cannot write rule sets');
select throws_ok($$ update tax_years set rule_set_id = pg_temp.c('draft') where id = pg_temp.c('year') $$, '23514', null, 'a draft rule set cannot be pinned');
select throws_ok($$ update tax_years set rule_set_id = pg_temp.c('other_ya') where id = pg_temp.c('year') $$, '23514', null, 'another YA''s rules cannot be pinned');
select throws_ok($$ update tax_years set year_of_assessment = 2098 where id = pg_temp.c('year') $$, '42501', null, 'the YA of a record cannot change');

-- Filing locks the year
select lives_ok($$ update tax_years set status = 'filed', filed_on = '2100-04-30', rule_set_id = pg_temp.c('verified') where id = pg_temp.c('year') $$, 'mark as filed with verified rules pinned');
select throws_ok($$ insert into tax_payments (tax_year_id, kind, amount) values (pg_temp.c('year'), 'pcb', 1) $$, '55000', null, 'a filed year takes no new entries');
select throws_ok($$ update tax_income_items set amount = 1 where tax_year_id = pg_temp.c('year') $$, '55000', null, 'a filed year''s entries cannot change');
select throws_ok($$ delete from tax_relief_claims where id = pg_temp.c('claim') $$, '55000', null, 'a filed year''s entries cannot be deleted');
select lives_ok($$ update tax_years set status = 'draft', filed_on = null, rule_set_id = null where id = pg_temp.c('year') $$, 'reopen');
select lives_ok($$ insert into tax_payments (tax_year_id, kind, amount) values (pg_temp.c('year'), 'instalment', 100) $$, 'reopened year accepts entries');

-- ---------------------------------------------------------------------------- B
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*) from tax_years) + (select count(*) from tax_income_items) + (select count(*) from tax_relief_claims)
          + (select count(*) from tax_payments) + (select count(*) from tax_claim_documents), 0::bigint, 'B sees none of A''s tax data');
select throws_ok($$ insert into tax_income_items (tax_year_id, kind, description, amount) values (pg_temp.c('year'), 'other', 'x', 1) $$,
                 '23503', null, 'B cannot add to A''s year (it is not B''s)');
select throws_ok($$ insert into tax_years (user_id, year_of_assessment) values ('aaaaaaaa-0000-0000-0000-00000000000a', 2090) $$, '42501', null, 'B cannot create a year for A');
select is_empty($$ update tax_payments set amount = 1 returning id $$, 'B''s update of A''s payments changes nothing');
select is_empty($$ delete from tax_years returning id $$, 'B cannot delete A''s years');
insert into tax_years (year_of_assessment) values (2099);
insert into tax_relief_claims (tax_year_id, relief_code, amount) select id, 'x', 1 from tax_years where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
select throws_ok($$ insert into tax_claim_documents (claim_id, document_id, workspace_id)
                   select id, pg_temp.c('doc'), pg_temp.c('a_ws') from tax_relief_claims $$, '42501', null, 'B cannot link A''s receipt to B''s claim');

reset role;
select is((select count(*) from tax_income_items where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 2::bigint, 'A''s income untouched');

select * from finish();
rollback;
