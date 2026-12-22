-- Training mode: sample workspaces are private, separate, one per user, and fully removable.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('dddddddd-0000-0000-0000-00000000000d', 'trainer@test.local'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'other@test.local');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-00000000000d","role":"authenticated"}', true);

select lives_ok($$ select public.start_training('personal') $$, 'start personal training');
select is((select count(*)::int from workspaces where is_training), 1, 'one training workspace');
select is((select count(*)::int from workspaces where kind = 'personal'), 2, 'real personal workspace kept alongside');
select ok((select count(*) from transactions t join workspaces w on w.id = t.workspace_id where w.is_training) > 30, 'sample transactions created');
select is((select count(*)::int from transactions t join workspaces w on w.id = t.workspace_id where not w.is_training), 0, 'real workspace untouched');
select ok((select bool_and(t.date <= current_date) from transactions t), 'no sample dated in the future');
select ok((select count(*) from budgets) >= 3 and (select count(*) from recurring_transactions) >= 3, 'budgets and recurring created');
select is((select sum(case when t.type = 'transfer' then 1 else 0 end)::int > 0 from transactions t), true, 'includes transfers');
select throws_ok($$ select public.start_training('business') $$, '23514', null, 'only one training workspace at a time');
select throws_ok($$ update workspaces set is_training = false where is_training $$, '42501', null, 'training flag cannot be changed by the client');
select throws_ok($$ insert into workspace_members (workspace_id, user_id, role)
                    select id, 'eeeeeeee-0000-0000-0000-00000000000e', 'viewer' from workspaces where is_training $$,
                 null, null, 'training workspace cannot be shared');

-- Another user sees none of it.
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-00000000000e","role":"authenticated"}', true);
select is((select count(*)::int from workspaces where is_training), 0, 'other user cannot see the training workspace');
select is((select count(*)::int from transactions), 0, 'other user cannot see sample transactions');
select lives_ok($$ select public.end_training() $$, 'ending with no training is a no-op');

select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-00000000000d","role":"authenticated"}', true);
select lives_ok($$ select public.end_training() $$, 'end training');
select is((select count(*)::int from workspaces), 1, 'only the real personal workspace remains');
select lives_ok($$ select public.start_training('business') $$, 'can start again (business sample)');

reset role;
select is((select count(*)::int from workspaces w where w.owner_id = 'dddddddd-0000-0000-0000-00000000000d' and w.kind = 'business' and w.is_training), 1,
          'business training workspace created');

select * from finish();
rollback;
