-- RULL commercial: the second demo user (the wife), for the "two phones" scene.
-- LOCAL, disposable Supabase only. Everything belongs to demo2@rull.local.
-- Personal workspace only. December: income 4,800.00; expenses 1,965.40.

\set ON_ERROR_STOP on

do $$
declare
  uid uuid := (select id from auth.users where email = 'demo2@rull.local');
  pws uuid := (select id from workspaces where owner_id = uid and kind = 'personal');
  bank uuid; cash uuid; ew uuid; sav uuid;
  m date; i int; f numeric;
  c_food uuid; c_tr uuid; c_bill uuid; c_shop uuid; c_sal uuid;
begin
  update profiles set display_name = 'Atiqah' where id = uid;
  update user_preferences set theme = 'dark', last_workspace_id = pws where user_id = uid;
  select id into c_food from categories where workspace_id = pws and name = 'Food & Drinks';
  select id into c_tr   from categories where workspace_id = pws and name = 'Transportation';
  select id into c_bill from categories where workspace_id = pws and name = 'Bills & Utilities';
  select id into c_shop from categories where workspace_id = pws and name = 'Shopping';
  select id into c_sal  from categories where workspace_id = pws and name = 'Salary';

  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'CIMB Savings', 'bank', 0, '2026-06-30', 1) returning id into bank;
  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'Cash', 'cash', 80, '2026-06-30', 2) returning id into cash;
  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'GrabPay', 'ewallet', 20, '2026-06-30', 3) returning id into ew;
  insert into accounts (workspace_id, name, type, opening_balance, opening_date, sort_order) values
    (pws, 'Emergency fund', 'savings', 2000, '2026-06-30', 4) returning id into sav;

  for i in 0..4 loop
    m := ('2026-07-01'::date + make_interval(months => i))::date;
    f := (array[0.97, 1.05, 0.92, 1.08, 1.01])[i + 1];
    insert into transactions (workspace_id, type, account_id, category_id, amount, date, description) values
      (pws, 'income',  bank, c_sal,  4800, m, 'Salary'),
      (pws, 'expense', bank, c_bill, round(310 * f, 2), m + 5, 'Phone & internet'),
      (pws, 'expense', bank, c_food, round(720 * f, 2), m + 8, 'Groceries & meals'),
      (pws, 'expense', ew,   c_tr,   round(260 * f, 2), m + 11, 'Grab & parking'),
      (pws, 'expense', bank, c_shop, round(640 * f, 2), m + 16, 'Clothes & home');
    insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, date, description) values
      (pws, 'transfer', bank, sav, 800, m + 2, 'Monthly savings'),
      (pws, 'transfer', bank, ew, 250, m + 3, 'GrabPay top-up');
  end loop;

  insert into transactions (workspace_id, type, account_id, category_id, amount, date, description) values
    (pws, 'income',  bank, c_sal,  4800.00, '2026-12-01', 'Salary'),
    (pws, 'expense', bank, c_bill,  128.00, '2026-12-04', 'Phone & internet'),
    (pws, 'expense', bank, c_bill,  189.50, '2026-12-06', 'Insurance'),
    (pws, 'expense', bank, c_food,  246.80, '2026-12-07', 'Weekly groceries'),
    (pws, 'expense', cash, c_food,   32.60, '2026-12-09', 'Breakfast & coffee'),
    (pws, 'expense', bank, c_food,  238.40, '2026-12-15', 'Weekly groceries'),
    (pws, 'expense', ew,   c_tr,    96.30, '2026-12-10', 'Grab rides'),
    (pws, 'expense', ew,   c_tr,    58.00, '2026-12-17', 'Parking'),
    (pws, 'expense', bank, c_shop,  412.90, '2026-12-12', 'Year-end sale'),
    (pws, 'expense', bank, c_shop,  562.90, '2026-12-19', 'Home decor');
  insert into transactions (workspace_id, type, account_id, transfer_account_id, amount, date, description) values
    (pws, 'transfer', bank, sav, 800, '2026-12-02', 'Monthly savings'),
    (pws, 'transfer', bank, ew, 250, '2026-12-03', 'GrabPay top-up');
end $$;
