-- =============================================================================
-- RULL · Security guard tests (pgTAP)
-- Whole-database checks that catch a future migration forgetting a rule:
-- every table protected by RLS, nothing reachable without signing in,
-- functions safe from search_path tricks, receipts bucket private.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '', 'every table in public has Row Level Security enabled');

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
     and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)),
  '', 'every table in public has at least one policy');

select is(
  (select coalesce(string_agg(c.relname || ':' || c.relforcerowsecurity::text, ', '), '') from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
     and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.roles @> '{public}')),
  '', 'no policy applies to every role (policies name authenticated explicitly)');

select is(
  (select coalesce(string_agg(distinct table_name, ', '), '') from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public'),
  '', 'signed-out users (anon) have no privileges on any table or view');

select is(
  (select coalesce(string_agg(p.proname, ', '), '') from pg_proc p
   where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  '', 'signed-out users (anon) cannot run any database function');

select is(
  (select coalesce(string_agg(distinct table_name || ':' || privilege_type, ', '), '') from information_schema.role_table_grants
   where grantee = 'authenticated' and table_schema = 'public' and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')),
  '', 'signed-in users cannot truncate tables, add triggers or reference tables');

select is(
  (select coalesce(string_agg(n.nspname || '.' || p.proname, ', '), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) s where s like 'search_path=%')),
  '', 'every RULL function pins its search_path');

select is(
  (select coalesce(string_agg(c.relname, ', '), '') from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
     and not coalesce(c.reloptions @> '{security_invoker=true}', false)),
  '', 'every view runs with the permissions of the person asking (security_invoker)');

select ok(not has_schema_privilege('anon', 'private', 'usage'), 'the private helper schema is closed to signed-out users');

select is(
  (select coalesce(string_agg(privilege_type, ',' order by privilege_type), '') from information_schema.role_table_grants
   where grantee = 'authenticated' and table_schema = 'public' and table_name = 'tax_rule_sets'),
  'SELECT', 'tax rules are read-only to signed-in users');

select results_eq(
  $$select public, file_size_limit is not null, allowed_mime_types is not null from storage.buckets where id = 'receipts'$$,
  $$values (false, true, true)$$,
  'receipts bucket is private, with a size limit and an allowed file-type list');

select is(
  (select count(*)::int from storage.buckets where public),
  0, 'no Storage bucket is public');

select is(
  (select coalesce(string_agg(t, ', '), '') from (
     select indrelid::regclass::text as t from pg_index
     where indrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
     group by indrelid, indkey::text, coalesce(indexprs::text, ''), coalesce(indpred::text, '')
     having count(*) > 1) d),
  '', 'no duplicate indexes');

select is(
  (select coalesce(string_agg(tablename || '.' || policyname, ', '), '') from pg_policies
   where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') ~ 'is_workspace_member|can_edit_workspace'),
  '', 'table policies use the once-per-query workspace lists, not a per-row membership check');

select * from finish();
rollback;
