-- Phase 6: notification preferences are bounded; YA 2025 v2 carries LHDN filing dates and v1 is unchanged.
begin;
select plan(5);

select is((select definition->'filing'->>'withoutBusiness' from tax_rule_sets where year_of_assessment = 2025 and version = 2), '2026-04-30', 'YA 2025 v2: Form BE deadline');
select is((select definition->'filing'->>'withBusiness' from tax_rule_sets where year_of_assessment = 2025 and version = 2), '2026-06-30', 'YA 2025 v2: Form B deadline');
select is((select definition - 'filing' from tax_rule_sets where year_of_assessment = 2025 and version = 2),
          (select definition from tax_rule_sets where year_of_assessment = 2025 and version = 1), 'v2 = v1 plus filing dates (no figure changed)');

insert into auth.users (id, email) values ('cccccccc-0000-0000-0000-00000000000c', 'notif@test.local');
select lives_ok($$ update user_preferences set notifications = '{"daysAhead": 3, "dismissed": ["recurring:x:2026-01-01"]}' where user_id = 'cccccccc-0000-0000-0000-00000000000c' $$, 'normal preferences save');
select throws_ok($$ update user_preferences set notifications = jsonb_build_object('dismissed', (select jsonb_agg(repeat('x', 100)) from generate_series(1, 400)))
                    where user_id = 'cccccccc-0000-0000-0000-00000000000c' $$, '23514', null, 'oversized notification preferences are refused');

select * from finish();
rollback;
