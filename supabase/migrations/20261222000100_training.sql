-- =============================================================================
-- RULL: training mode
--
-- A training workspace is an ordinary workspace marked is_training = true and
-- filled with clearly fake sample data, for showing a new user how RULL works.
--
-- * It is separate from real data: its own accounts, categories and
--   transactions, never mixed into another workspace's totals.
-- * Only its owner can see it (same RLS as every workspace); nobody can be
--   added to it.
-- * One per user. Starting it never touches real workspaces; ending it
--   deletes the training workspace and everything in it.
-- * It does not count toward the 10-business-workspace limit, and a
--   "personal" training workspace is allowed next to the real personal one.
-- * Sample dates are relative to the day training starts (last 3 months),
--   so the dashboard, budgets and reminders look alive.
-- * Tax records belong to the user, not to a workspace, so training adds
--   none.
-- =============================================================================

alter table public.workspaces add column is_training boolean not null default false;

-- The "one personal workspace" rule is about the REAL personal workspace.
drop index public.workspaces_one_personal_per_owner;
create unique index workspaces_one_personal_per_owner
  on public.workspaces (owner_id) where kind = 'personal' and not is_training;
create unique index workspaces_one_training_per_owner
  on public.workspaces (owner_id) where is_training;

-- is_training can never change (clients have no UPDATE grant on it either).
create or replace function private.workspaces_guard_training()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_training is distinct from old.is_training then
    raise exception 'training flag cannot be changed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.workspaces_guard_training() from public;
create trigger workspaces_guard_training
  before update on public.workspaces
  for each row execute function private.workspaces_guard_training();

-- Nobody but the owner can ever be a member of a training workspace.
create or replace function private.members_guard_training()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.workspaces w
    where w.id = new.workspace_id and w.is_training and w.owner_id <> new.user_id
  ) then
    raise exception 'training workspaces cannot be shared' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.members_guard_training() from public;
create trigger workspace_members_guard_training
  before insert or update on public.workspace_members
  for each row execute function private.members_guard_training();

-- Business limit counts real business workspaces only.
create or replace function public.create_workspace(
  _name text,
  _kind public.workspace_kind default 'business'
)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _ws public.workspaces;
begin
  if _uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if _kind <> 'business' then
    raise exception 'only business workspaces can be created' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.workspaces w
      where w.owner_id = _uid and w.kind = 'business' and not w.is_training) >= 10 then
    raise exception 'workspace limit reached' using errcode = 'check_violation';
  end if;

  insert into public.workspaces (name, kind, owner_id)
  values (btrim(_name), _kind, _uid)
  returning * into _ws;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (_ws.id, _uid, 'owner');

  perform private.log_activity(_ws.id, 'workspace.created', 'workspace', _ws.id,
                               jsonb_build_object('kind', _kind));
  return _ws;
end;
$$;

-- -----------------------------------------------------------------------------
-- Sample data helpers (private; called only by start_training)
-- -----------------------------------------------------------------------------

-- Adds one sample transaction unless its date is in the future.
create or replace function private.training_tx(
  _ws uuid, _type public.transaction_type, _account uuid, _to uuid,
  _category text, _amount numeric, _date date, _description text, _tags text[] default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _cat uuid;
  _id uuid;
begin
  if _date > current_date then
    return;
  end if;
  if _category is not null then
    select c.id into _cat from public.categories c where c.workspace_id = _ws and c.name = _category;
  end if;
  insert into public.transactions (workspace_id, type, account_id, transfer_account_id, category_id, amount, date, description)
  values (_ws, _type, _account, _to, _cat, round(_amount, 2), _date, _description)
  returning id into _id;
  if _tags is not null then
    perform public.set_transaction_tags(_id, _tags);
  end if;
end;
$$;
revoke all on function private.training_tx(uuid, public.transaction_type, uuid, uuid, text, numeric, date, text, text[]) from public;

create or replace function private.training_cat(_ws uuid, _name text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.categories c where c.workspace_id = _ws and c.name = _name;
$$;
revoke all on function private.training_cat(uuid, text) from public;

-- Next date on or after today that falls on day _day of a month.
create or replace function private.training_next_day(_day int)
returns date
language sql
stable
set search_path = ''
as $$
  select case
    when (date_trunc('month', current_date)::date + (_day - 1)) >= current_date
      then date_trunc('month', current_date)::date + (_day - 1)
    else (date_trunc('month', current_date) + interval '1 month')::date + (_day - 1)
  end;
$$;
revoke all on function private.training_next_day(int) from public;

create or replace function private.seed_training_personal(_ws uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _start date := (date_trunc('month', current_date) - interval '2 months')::date;
  _bank uuid; _cash uuid; _tng uuid; _card uuid; _asb uuid;
  _m date;
  _f numeric;
begin
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'Maybank Savings', 'bank', 3200, _start - 1) returning id into _bank;
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'Cash', 'cash', 150, _start - 1) returning id into _cash;
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'Touch ''n Go eWallet', 'ewallet', 40, _start - 1) returning id into _tng;
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'CIMB Visa', 'credit_card', -420, _start - 1) returning id into _card;
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'ASB', 'investment', 12000, _start - 1) returning id into _asb;

  for i in 0..2 loop
    _m := (_start + make_interval(months => i))::date;
    _f := 1 + 0.06 * i;   -- months differ a little
    perform private.training_tx(_ws, 'expense', _bank, null, 'Housing', 1200, _m, 'House rent');
    perform private.training_tx(_ws, 'transfer', _bank, _tng, null, 100, _m + 1, 'Touch ''n Go top-up');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Groceries', 186.40 * _f, _m + 2, 'Lotus''s');
    perform private.training_tx(_ws, 'expense', _cash, null, 'Food & Drinks', 12.50, _m + 3, 'Nasi lemak & teh tarik');
    perform private.training_tx(_ws, 'expense', _card, null, 'Transportation', 80, _m + 5, 'Petrol RON95');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Bills & Utilities', 142.35 * _f, _m + 6, 'TNB electricity');
    perform private.training_tx(_ws, 'expense', _tng, null, 'Food & Drinks', 34.90, _m + 7, 'GrabFood');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Bills & Utilities', 139, _m + 9, 'Unifi 300Mbps');
    perform private.training_tx(_ws, 'transfer', _bank, _cash, null, 300, _m + 10, 'ATM withdrawal');
    perform private.training_tx(_ws, 'expense', _card, null, 'Shopping', 89.90 * _f, _m + 11, 'Shopee');
    perform private.training_tx(_ws, 'expense', _cash, null, 'Groceries', 152.80 * _f, _m + 13, 'Mydin');
    perform private.training_tx(_ws, 'expense', _card, null, 'Entertainment', 55, _m + 14, 'Netflix');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Food & Drinks', 98 * _f, _m + 16, 'Family dinner', array['family']);
    perform private.training_tx(_ws, 'expense', _tng, null, 'Transportation', 18.60, _m + 19, 'Grab ride');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Zakat & Charity', 120, _m + 20, 'Zakat pendapatan');
    perform private.training_tx(_ws, 'transfer', _bank, _card, null, 300, _m + 21, 'Credit card payment');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Groceries', 210.15 * _f, _m + 22, 'Jaya Grocer', array['family']);
    perform private.training_tx(_ws, 'income', _bank, null, 'Salary', 5800, _m + 24, 'Salary');
    perform private.training_tx(_ws, 'expense', _card, null, 'Food & Drinks', 19.50, _m + 26, 'Starbucks');
    perform private.training_tx(_ws, 'income', _bank, null, 'Freelance', 450 + 150 * i, _m + 4, 'Logo design job', array['side-income']);
    if i = 1 then
      perform private.training_tx(_ws, 'expense', _cash, null, 'Healthcare', 45, _m + 18, 'Clinic visit');
    end if;
  end loop;

  insert into public.budgets (workspace_id, category_id, amount, alert_percent) values
    (_ws, private.training_cat(_ws, 'Food & Drinks'), 250, 80),
    (_ws, private.training_cat(_ws, 'Groceries'), 600, 80),
    (_ws, private.training_cat(_ws, 'Transportation'), 250, 80),
    (_ws, null, 3500, 90);

  -- Recurring: one due today and one in two days, so reminders show up.
  insert into public.recurring_transactions
    (workspace_id, type, account_id, category_id, amount, description, frequency, start_date) values
    (_ws, 'income', _bank, private.training_cat(_ws, 'Salary'), 5800, 'Salary', 'monthly', private.training_next_day(25)),
    (_ws, 'expense', _bank, private.training_cat(_ws, 'Housing'), 1200, 'House rent', 'monthly', private.training_next_day(1)),
    (_ws, 'expense', _bank, private.training_cat(_ws, 'Bills & Utilities'), 139, 'Unifi 300Mbps', 'monthly', current_date),
    (_ws, 'expense', _card, private.training_cat(_ws, 'Entertainment'), 55, 'Netflix', 'monthly', current_date + 2);
end;
$$;
revoke all on function private.seed_training_personal(uuid) from public;

create or replace function private.seed_training_business(_ws uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _start date := (date_trunc('month', current_date) - interval '2 months')::date;
  _bank uuid; _petty uuid; _card uuid;
  _m date;
  _f numeric;
begin
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'Maybank Business', 'bank', 12000, _start - 1) returning id into _bank;
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'Petty cash', 'cash', 300, _start - 1) returning id into _petty;
  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date) values
    (_ws, 'Business card', 'credit_card', 0, _start - 1) returning id into _card;

  for i in 0..2 loop
    _m := (_start + make_interval(months => i))::date;
    _f := 1 + 0.08 * i;
    perform private.training_tx(_ws, 'expense', _bank, null, 'Rent', 2500, _m, 'Shop rent');
    perform private.training_tx(_ws, 'income', _bank, null, 'Sales', 4800 * _f, _m + 2, 'Invoice #' || (1041 + i * 3) || ' - Syarikat ABC', array['client-abc']);
    perform private.training_tx(_ws, 'expense', _bank, null, 'Cost of Goods Sold', 1650 * _f, _m + 3, 'Stock from supplier');
    perform private.training_tx(_ws, 'expense', _card, null, 'Software & Subscriptions', 68, _m + 4, 'Canva Pro');
    perform private.training_tx(_ws, 'expense', _card, null, 'Marketing', 450, _m + 5, 'Facebook ads');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Utilities', 380 * _f, _m + 6, 'TNB shop');
    perform private.training_tx(_ws, 'transfer', _bank, _petty, null, 200, _m + 8, 'Petty cash top-up');
    perform private.training_tx(_ws, 'expense', _petty, null, 'Office Supplies', 45.80, _m + 9, 'Stationery');
    perform private.training_tx(_ws, 'income', _bank, null, 'Service Revenue', 1200, _m + 11, 'Installation service');
    perform private.training_tx(_ws, 'expense', _petty, null, 'Transport & Travel', 120, _m + 12, 'Fuel & tolls');
    perform private.training_tx(_ws, 'income', _bank, null, 'Sales', 2350 * _f, _m + 14, 'Walk-in sales');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Bank Charges', 12, _m + 15, 'Bank charges');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Salaries & Wages', 2200, _m + 24, 'Staff salary');
    perform private.training_tx(_ws, 'expense', _bank, null, 'Owner Drawings', 1500, _m + 25, 'Owner drawing');
    perform private.training_tx(_ws, 'transfer', _bank, _card, null, 518, _m + 26, 'Card payment');
    if i = 1 then
      perform private.training_tx(_ws, 'expense', _bank, null, 'Professional Fees', 300, _m + 20, 'Accountant');
    end if;
    if i = 0 then
      perform private.training_tx(_ws, 'income', _bank, null, 'Owner Contribution', 5000, _m + 1, 'Extra capital from owner');
    end if;
  end loop;

  insert into public.budgets (workspace_id, category_id, amount, alert_percent) values
    (_ws, private.training_cat(_ws, 'Marketing'), 600, 80),
    (_ws, private.training_cat(_ws, 'Utilities'), 450, 80),
    (_ws, null, 9000, 90);

  insert into public.recurring_transactions
    (workspace_id, type, account_id, category_id, amount, description, frequency, start_date) values
    (_ws, 'expense', _bank, private.training_cat(_ws, 'Rent'), 2500, 'Shop rent', 'monthly', private.training_next_day(1)),
    (_ws, 'expense', _bank, private.training_cat(_ws, 'Salaries & Wages'), 2200, 'Staff salary', 'monthly', private.training_next_day(25)),
    (_ws, 'expense', _card, private.training_cat(_ws, 'Software & Subscriptions'), 68, 'Canva Pro', 'monthly', current_date);
end;
$$;
revoke all on function private.seed_training_business(uuid) from public;

-- -----------------------------------------------------------------------------
-- RPC: start training (creates the caller's training workspace with samples)
-- -----------------------------------------------------------------------------
create or replace function public.start_training(_kind public.workspace_kind default 'personal')
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _ws public.workspaces;
begin
  if _uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if exists (select 1 from public.workspaces w where w.owner_id = _uid and w.is_training) then
    raise exception 'Training mode is already on. End it first to start again.' using errcode = 'check_violation';
  end if;

  insert into public.workspaces (name, kind, owner_id, is_training)
  values (case _kind when 'business' then 'Training · Sample business' else 'Training · Sample personal' end,
          _kind, _uid, true)
  returning * into _ws;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (_ws.id, _uid, 'owner');

  if _kind = 'business' then
    perform private.seed_training_business(_ws.id);
  else
    perform private.seed_training_personal(_ws.id);
  end if;

  perform private.log_activity(_ws.id, 'training.started', 'workspace', _ws.id,
                               jsonb_build_object('kind', _kind));
  return _ws;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC: end training (deletes the caller's training workspace and its data).
-- Receipt files must be removed by the app first (Storage objects can't be
-- deleted from SQL); this refuses while any receipt is still attached.
-- -----------------------------------------------------------------------------
create or replace function public.end_training()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _ws uuid;
begin
  if _uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select w.id into _ws from public.workspaces w where w.owner_id = _uid and w.is_training;
  if _ws is null then
    return;   -- nothing to end
  end if;
  if exists (select 1 from public.documents d where d.workspace_id = _ws) then
    raise exception 'remove the training receipts first' using errcode = 'check_violation';
  end if;
  delete from public.workspaces w where w.id = _ws and w.is_training and w.owner_id = _uid;
end;
$$;

revoke all on function public.start_training(public.workspace_kind) from public, anon;
revoke all on function public.end_training() from public, anon;
grant execute on function public.start_training(public.workspace_kind) to authenticated;
grant execute on function public.end_training() to authenticated;
