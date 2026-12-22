-- RULL commercial: demonstration data for a LOCAL, disposable Supabase only.
-- Never run this against production. Everything belongs to demo@rull.local.
-- Figures follow the commercial brief (all RM):
--   Personal, December: income 5,500.00, expenses 2,180.00, bank 12,850.50
--   Business "RULL Demo Enterprise", December: sales 18,500.00,
--   expenses 9,250.00, profit 9,250.00, owner drawings 2,000.00
-- Earlier months (Jul–Nov) fill the charts and the period comparison.

\set ON_ERROR_STOP on

-- Business workspace, created through the app's own RPC as the demo user.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from auth.users where email = 'demo@rull.local'), 'role', 'authenticated')::text, true);
select create_workspace('RULL Demo Enterprise', 'business');
commit;

do $$
declare
  uid uuid := (select id from auth.users where email = 'demo@rull.local');
  pws uuid := (select id from workspaces where owner_id = uid and kind = 'personal');
  bws uuid := (select id from workspaces where owner_id = uid and kind = 'business');
  bank uuid; cash uuid; tng uuid; sav uuid;
  bbank uuid; bcard uuid;
  m date;
  i int;
  f numeric;
  cur numeric;
  c_food uuid; c_tr uuid; c_bill uuid; c_shop uuid; c_sal uuid; c_free uuid;
  c_sales uuid; c_mkt uuid; c_util uuid; c_eq uuid; c_soft uuid; c_draw uuid; c_svc uuid;
  ty uuid;
begin
  update profiles set display_name = 'Hafirull' where id = uid;
  update user_preferences set theme = 'dark', last_workspace_id = pws,
    -- Reminders: bills due within a week; budget and tax reminders off for this demo user.
    notifications = '{"recurring": true, "budgets": false, "tax": false, "daysAhead": 7}'::jsonb
    where user_id = uid;

  -- ---------------- Personal ----------------
  select id into c_food from categories where workspace_id = pws and name = 'Food & Drinks';
  select id into c_tr   from categories where workspace_id = pws and name = 'Transportation';
  select id into c_bill from categories where workspace_id = pws and name = 'Bills & Utilities';
  select id into c_shop from categories where workspace_id = pws and name = 'Shopping';
  select id into c_sal  from categories where workspace_id = pws and name = 'Salary';
  select id into c_free from categories where workspace_id = pws and name = 'Freelance';

  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'Maybank Savings', 'bank', 0, '2026-06-30', 1) returning id into bank;
  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'Cash', 'cash', 220, '2026-06-30', 2) returning id into cash;
  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'Touch ''n Go eWallet', 'ewallet', 35, '2026-06-30', 3) returning id into tng;
  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'Savings', 'savings', 6000, '2026-06-30', 4) returning id into sav;

  -- Jul–Nov: steady salary, varied spending; "Savings" is a transfer, never an expense.
  for i in 0..4 loop
    m := ('2026-07-01'::date + make_interval(months => i))::date;
    f := (array[1.06, 0.94, 1.12, 0.98, 1.03])[i + 1];
    insert into transactions (workspace_id, type, account_id, category_id, amount, date, description) values
      (pws, 'income',  bank, c_sal,  5500, m, 'Salary'),
      (pws, 'expense', bank, c_bill, round(540 * f, 2), m + 4, 'TNB, Unifi & water'),
      (pws, 'expense', bank, c_food, round(610 * f, 2), m + 9, 'Groceries & meals'),
      (pws, 'expense', tng,  c_tr,   round(320 * f, 2), m + 12, 'Petrol & tolls'),
      (pws, 'expense', bank, c_shop, round(590 * f, 2), m + 17, 'Shopee & Lazada');
    insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, date, description) values
      (pws, 'transfer', bank, sav, 1000, m + 2, 'Monthly savings'),
      (pws, 'transfer', bank, tng, 400, m + 3, 'Touch ''n Go top-up');
    if i in (1, 3) then
      insert into transactions (workspace_id, type, account_id, category_id, amount, date, description) values
        (pws, 'income', bank, c_free, 800, m + 20, 'Freelance design job');
    end if;
  end loop;

  -- December: income 5,500.00; expenses 2,180.00 (Food 620 · Transport 340 · Bills 560 · Shopping 660).
  insert into transactions (workspace_id, type, account_id, category_id, amount, date, description) values
    (pws, 'income',  bank, c_sal,  5500.00, '2026-12-01', 'Salary'),
    (pws, 'expense', bank, c_bill,  139.00, '2026-12-03', 'Unifi 300Mbps'),
    (pws, 'expense', bank, c_bill,  286.40, '2026-12-05', 'TNB electricity'),
    (pws, 'expense', bank, c_bill,  134.60, '2026-12-06', 'Air Selangor & phone bill'),
    (pws, 'expense', cash, c_food,   18.50, '2026-12-02', 'Nasi lemak & teh tarik'),
    (pws, 'expense', bank, c_food,  212.30, '2026-12-07', 'Lotus''s groceries'),
    (pws, 'expense', tng,  c_food,   64.90, '2026-12-10', 'GrabFood dinner'),
    (pws, 'expense', bank, c_food,  168.40, '2026-12-14', 'Family dinner'),
    (pws, 'expense', bank, c_food,  155.90, '2026-12-19', 'Jaya Grocer'),
    (pws, 'expense', tng,  c_tr,    120.00, '2026-12-04', 'Petrol RON95'),
    (pws, 'expense', tng,  c_tr,     38.60, '2026-12-08', 'Toll & parking'),
    (pws, 'expense', tng,  c_tr,     95.40, '2026-12-12', 'Grab rides'),
    (pws, 'expense', tng,  c_tr,     86.00, '2026-12-18', 'Petrol RON95'),
    (pws, 'expense', bank, c_shop,  249.00, '2026-12-09', 'Shopee 12.12'),
    (pws, 'expense', bank, c_shop,  189.90, '2026-12-13', 'Uniqlo'),
    (pws, 'expense', bank, c_shop,  221.10, '2026-12-16', 'Home essentials');
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, date, description) values
    (pws, 'transfer', bank, sav, 1000, '2026-12-02', 'Monthly savings'),
    (pws, 'transfer', bank, tng, 500,  '2026-12-03', 'Touch ''n Go top-up'),
    (pws, 'transfer', bank, cash, 100, '2026-12-11', 'ATM withdrawal');

  -- Set the bank's opening balance so it ends at exactly RM 12,850.50.
  select balance into cur from account_balances where account_id = bank;
  update accounts set opening_balance = 12850.50 - cur where id = bank;

  insert into budgets (workspace_id, category_id, amount, alert_percent) values
    (pws, null, 2800, 90), (pws, c_food, 800, 80), (pws, c_tr, 450, 80), (pws, c_shop, 700, 80);

  -- Upcoming monthly bills (the app works out the next due date from start_date).
  insert into recurring_transactions (workspace_id, type, account_id, category_id, amount, description, frequency, start_date) values
    (pws, 'expense', bank, c_bill, 286.40, 'TNB electricity', 'monthly', '2026-12-28'),
    (pws, 'expense', bank, (select id from categories where workspace_id = pws and name = 'Entertainment'), 54.90, 'Netflix', 'monthly', '2026-12-27'),
    (pws, 'expense', bank, c_bill, 139.00, 'Unifi 300Mbps', 'monthly', '2027-01-03'),
    (pws, 'expense', bank, c_bill, 42.00, 'Air Selangor', 'monthly', '2027-01-06'),
    (pws, 'expense', bank, (select id from categories where workspace_id = pws and name = 'Insurance'), 200.00, 'Takaful protection', 'monthly', '2027-01-08');
  insert into recurring_transactions (workspace_id, type, account_id, transfer_account_id, amount, description, frequency, start_date) values
    (pws, 'transfer', bank, sav, 1000, 'Monthly savings', 'monthly', '2027-01-02');
  insert into recurring_transactions (workspace_id, type, account_id, category_id, amount, description, frequency, start_date) values
    (pws, 'income', bank, c_sal, 5500, 'Salary', 'monthly', '2027-01-01');

  -- ---------------- Business ----------------
  select id into c_sales from categories where workspace_id = bws and name = 'Sales';
  select id into c_svc   from categories where workspace_id = bws and name = 'Service Revenue';
  select id into c_mkt   from categories where workspace_id = bws and name = 'Marketing';
  select id into c_util  from categories where workspace_id = bws and name = 'Utilities';
  select id into c_eq    from categories where workspace_id = bws and name = 'Equipment';
  select id into c_soft  from categories where workspace_id = bws and name = 'Software & Subscriptions';
  select id into c_draw  from categories where workspace_id = bws and name = 'Owner Drawings';

  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (bws, 'Maybank Business', 'bank', 25000, '2026-06-30', 1) returning id into bbank;
  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (bws, 'Business card', 'credit_card', 0, '2026-06-30', 2) returning id into bcard;

  for i in 0..4 loop
    m := ('2026-07-01'::date + make_interval(months => i))::date;
    f := (array[0.82, 0.88, 0.93, 0.86, 0.95])[i + 1];
    insert into transactions (workspace_id, type, account_id, category_id, amount, date, description) values
      (bws, 'income',  bbank, c_sales, round(10500 * f, 2), m + 5,  'Invoice batch'),
      (bws, 'income',  bbank, c_sales, round(6000 * f, 2),  m + 18, 'Retail sales'),
      (bws, 'expense', bcard, c_mkt,   round(2300 * f, 2),  m + 6,  'Meta & Google ads'),
      (bws, 'expense', bbank, c_util,  round(1150 * f, 2),  m + 8,  'TNB & internet (office)'),
      (bws, 'expense', bbank, c_eq,    round(4100 * f, 2),  m + 14, 'Equipment'),
      (bws, 'expense', bcard, c_soft,  round(1250 * f, 2),  m + 2,  'Software subscriptions'),
      (bws, 'expense', bbank, c_draw,  2000, m + 25, 'Owner drawing');
    insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, date, description) values
      (bws, 'transfer', bbank, bcard, round(2300 * f, 2) + round(1250 * f, 2), m + 20, 'Card payment');
  end loop;

  -- December: sales 18,500.00; expenses 9,250.00 (Marketing 2,450 · Utilities 1,180 · Equipment 4,300 · Software 1,320);
  -- owner drawings 2,000.00 (not an expense).
  insert into transactions (workspace_id, type, account_id, category_id, amount, date, description) values
    (bws, 'income',  bbank, c_sales, 6200.00, '2026-12-03', 'Invoice #2041 · Syarikat Maju'),
    (bws, 'income',  bbank, c_sales, 4850.00, '2026-12-08', 'Invoice #2042 · Kedai Cahaya'),
    (bws, 'income',  bbank, c_sales, 3950.00, '2026-12-14', 'Invoice #2043 · Bina Teguh'),
    (bws, 'income',  bbank, c_sales, 3500.00, '2026-12-19', 'Retail sales'),
    (bws, 'expense', bcard, c_mkt,   1650.00, '2026-12-04', 'Meta ads'),
    (bws, 'expense', bcard, c_mkt,    800.00, '2026-12-15', 'Google ads'),
    (bws, 'expense', bbank, c_util,   780.00, '2026-12-06', 'TNB (office)'),
    (bws, 'expense', bbank, c_util,   400.00, '2026-12-07', 'Business fibre'),
    (bws, 'expense', bbank, c_eq,    4300.00, '2026-12-11', 'Laptop & printer'),
    (bws, 'expense', bcard, c_soft,   680.00, '2026-12-02', 'Accounting & design software'),
    (bws, 'expense', bcard, c_soft,   640.00, '2026-12-16', 'Cloud & domain renewals'),
    (bws, 'expense', bbank, c_draw,  2000.00, '2026-12-20', 'Owner drawing');
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, date, description) values
    (bws, 'transfer', bbank, bcard, 3770.00, '2026-12-18', 'Card payment');

  insert into budgets (workspace_id, category_id, amount, alert_percent) values
    (bws, null, 11000, 90), (bws, c_mkt, 3000, 80), (bws, c_eq, 5000, 80);

  -- ---------------- Tax, YA 2025 (estimate inputs) ----------------
  insert into tax_years (user_id, year_of_assessment, residency, marital_status)
    values (uid, 2025, 'resident', 'single') returning id into ty;
  insert into tax_income_items (tax_year_id, user_id, kind, description, amount) values
    (ty, uid, 'employment', 'Salary (EA form)', 66000),
    (ty, uid, 'employment', 'Bonus', 5500);
  insert into tax_relief_claims (tax_year_id, user_id, relief_code, amount, description, confirmed) values
    (ty, uid, 'epf', 7810, 'EPF contributions (11%)', true),
    (ty, uid, 'life_insurance', 2400, 'Life insurance premiums', true),
    (ty, uid, 'socso', 297, 'SOCSO / EIS', true),
    (ty, uid, 'lifestyle', 2150, 'Books, phone, internet', true),
    (ty, uid, 'medical_checks', 450, 'Full medical check-up', true),
    (ty, uid, 'education_medical_insurance', 1800, 'Medical insurance', true),
    (ty, uid, 'sports', 680, 'Gym & badminton', false);
  insert into tax_payments (tax_year_id, user_id, kind, amount, paid_on, reference) values
    (ty, uid, 'pcb', 3840, '2025-12-31', 'PCB Jan–Dec 2025 (EA form)'),
    (ty, uid, 'zakat', 400, '2025-11-20', 'Zakat pendapatan');
end $$;
