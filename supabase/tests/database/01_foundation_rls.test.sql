-- =============================================================================
-- RULL · Foundation security tests (pgTAP)
-- Run with:  npx supabase test db
--
-- Simulates two real users (A = owner with business, B = second user) and
-- tries to read/modify each other's data the way a malicious client would:
-- by sending other users' IDs directly to the API.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres): two users created through auth.users, exactly like
-- the Supabase Auth admin API does. The signup trigger must bootstrap them.
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'a@pgtap.test', '{"display_name":"User A"}'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'b@pgtap.test', '{}');

create temporary table ids as
select
  (select id from public.workspaces where owner_id = 'aaaaaaaa-0000-0000-0000-00000000000a' and kind = 'personal') as a_personal,
  (select id from public.workspaces where owner_id = 'bbbbbbbb-0000-0000-0000-00000000000b' and kind = 'personal') as b_personal;
grant select on ids to authenticated, anon;

-- Bootstrap ------------------------------------------------------------------
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
          'User A', 'signup trigger creates profile with display name');
select is((select display_name from public.profiles where id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
          'b', 'display name falls back to email local part');
select isnt((select a_personal from ids), null, 'personal workspace created for A');
select isnt((select b_personal from ids), null, 'personal workspace created for B');
select is((select role::text from public.workspace_members
           where workspace_id = (select a_personal from ids)
             and user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
          'owner', 'A is owner of their personal workspace');
select is((select last_workspace_id from public.user_preferences
           where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
          (select b_personal from ids), 'preferences default to personal workspace');

-- Integrity triggers (even as postgres / service role) ------------------------
select throws_ok(
  $$ insert into public.workspace_members (workspace_id, user_id, role)
     values ((select a_personal from ids), 'bbbbbbbb-0000-0000-0000-00000000000b', 'viewer') $$,
  '23514', 'personal workspaces cannot be shared',
  'nobody can add a second member to a personal workspace');

select throws_ok(
  $$ insert into public.workspaces (name, kind, owner_id)
     values ('Second', 'personal', 'aaaaaaaa-0000-0000-0000-00000000000a') $$,
  '23505', null, 'only one personal workspace per user');

select throws_ok(
  $$ delete from public.workspace_members
     where workspace_id = (select a_personal from ids)
       and user_id = 'aaaaaaaa-0000-0000-0000-00000000000a' $$,
  '23514', 'the workspace owner cannot be removed',
  'owner membership cannot be deleted');

-- ===========================================================================
-- Act as USER A
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select lives_ok(
  $$ select public.create_workspace('Lumière Studio') $$,
  'A can create a business workspace via RPC');

select is((select count(*)::int from public.workspaces), 2,
          'A sees exactly their two workspaces (personal + business)');
select is((select count(*)::int from public.workspaces where kind = 'business'), 1,
          'A sees their business workspace');
select is((select count(*)::int from public.profiles), 1, 'A sees only their own profile');

select throws_ok(
  $$ select public.create_workspace('Another personal', 'personal') $$,
  '23514', 'only business workspaces can be created',
  'personal workspaces cannot be created through the RPC');

select throws_ok(
  $$ insert into public.workspaces (name, kind, owner_id)
     values ('Sneaky', 'business', 'aaaaaaaa-0000-0000-0000-00000000000a') $$,
  '42501', null, 'direct workspace insert is denied');

select throws_ok(
  $$ update public.workspaces set kind = 'business' where id = (select a_personal from ids) $$,
  '42501', null, 'workspace kind column is not updatable by clients');

select lives_ok(
  $$ update public.workspaces set name = 'My money' where id = (select a_personal from ids) $$,
  'A can rename own workspace');

-- ===========================================================================
-- Act as USER B — attempt to reach A's data
-- ===========================================================================
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);

select is((select count(*)::int from public.workspaces), 1, 'B sees only their own workspace');
select is((select count(*)::int from public.workspaces where id = (select a_personal from ids)), 0,
          'B cannot read A''s personal workspace by ID');
select is((select count(*)::int from public.workspaces where kind = 'business'), 0,
          'B cannot see A''s business workspace');
select is((select count(*)::int from public.workspace_members
           where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 0,
          'B cannot list A''s memberships');
select is((select count(*)::int from public.profiles
           where id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 0, 'B cannot read A''s profile');
select is((select count(*)::int from public.user_preferences
           where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 0, 'B cannot read A''s preferences');
select is((select count(*)::int from public.activity_logs
           where actor_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 0, 'B cannot read A''s activity');

select throws_ok(
  $$ insert into public.workspace_members (workspace_id, user_id, role)
     values ((select id from public.workspaces limit 0), 'bbbbbbbb-0000-0000-0000-00000000000b', 'editor') $$,
  '42501', null, 'B cannot insert memberships directly');

-- Updates against invisible rows silently affect 0 rows under RLS.
update public.workspaces set name = 'Hacked' where id = (select a_personal from ids);
update public.profiles set display_name = 'Hacked' where id = 'aaaaaaaa-0000-0000-0000-00000000000a';

select throws_ok(
  $$ update public.user_preferences set last_workspace_id = (select a_personal from ids)
     where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' $$,
  '42501', null, 'B cannot point preferences at A''s workspace');

select throws_ok(
  $$ insert into public.activity_logs (action, entity_type) values ('x', 'y') $$,
  '42501', null, 'activity log is not writable by clients');

select throws_ok(
  $$ select private.log_activity(null, 'x', 'y', null) $$,
  '42501', null, 'private helper log_activity is not callable by clients');

-- ===========================================================================
-- Signed-out (anon)
-- ===========================================================================
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok($$ select count(*) from public.workspaces $$, '42501', null,
                 'anon cannot read workspaces');
select throws_ok($$ select count(*) from public.profiles $$, '42501', null,
                 'anon cannot read profiles');
select throws_ok($$ select public.create_workspace('x') $$, '42501', null,
                 'anon cannot call create_workspace');

-- ===========================================================================
-- Verify as postgres that B's attempted writes had no effect
-- ===========================================================================
reset role;
select is((select name from public.workspaces where id = (select a_personal from ids)), 'My money',
          'A''s workspace name unchanged by B');
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
          'User A', 'A''s profile unchanged by B');
select is((select count(*)::int from public.activity_logs l join public.workspaces w on w.id = l.workspace_id
           where l.action = 'workspace.created'
             and w.owner_id in ('aaaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000b')), 3,
          'workspace creations are audit-logged (2 personal + 1 business)');

select * from finish();
rollback;
