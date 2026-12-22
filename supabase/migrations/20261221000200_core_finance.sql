-- =============================================================================
-- RULL · Migration 0002 · Core finance
-- Accounts, categories, tags, transactions (incl. transfers), recurring
-- transactions, budgets, plus the SQL that computes balances and summaries.
--
-- Money rules:
--   * numeric(19,4): exact decimals, never floating point.
--   * Amounts are always stored POSITIVE. The transaction type gives direction.
--   * A transaction's currency is always its account's currency (set by the
--     database, not trusted from the client).
--   * Nothing is ever converted between currencies automatically. A transfer
--     between accounts in different currencies records BOTH amounts as entered.
--
-- Integrity rules:
--   * Composite foreign keys (id, workspace_id) guarantee that a transaction
--     can only reference accounts/categories/recurring templates in the SAME
--     workspace — a client cannot link records across workspaces, even with a
--     valid ID from somewhere else.
--   * A transfer is ONE row with a source and a destination account. It moves
--     money between accounts and is never counted as income or expense.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.account_type as enum
  ('cash', 'bank', 'savings', 'ewallet', 'credit_card', 'loan', 'investment', 'other');

create type public.category_kind as enum ('income', 'expense');

-- How a category is treated in income/expense reports:
--   normal             counted as income or expense
--   owner_drawing      business money taken by the owner (NOT a business expense)
--   owner_contribution owner putting money into the business (NOT business income)
--   excluded           neither income nor expense (e.g. personal receipt of drawings,
--                      refunds you choose not to count, reimbursements)
create type public.report_treatment as enum
  ('normal', 'owner_drawing', 'owner_contribution', 'excluded');

create type public.transaction_type as enum ('income', 'expense', 'transfer');

create type public.recurrence_frequency as enum ('daily', 'weekly', 'monthly', 'yearly');

-- -----------------------------------------------------------------------------
-- Shared guards
-- -----------------------------------------------------------------------------

-- Rows never move between workspaces.
create or replace function private.prevent_workspace_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'records cannot be moved between workspaces' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- created_by is always the real caller, never a client-supplied value.
create or replace function private.stamp_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
  else
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

-- Generic audit trigger. Records WHAT happened, never amounts or descriptions.
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row record;
  _meta jsonb := '{}'::jsonb;
begin
  if tg_op = 'DELETE' then _row := old; else _row := new; end if;
  -- When a whole workspace is being deleted its rows cascade away; its log goes
  -- with it, so there is nothing to record (and no workspace to point at).
  if tg_op = 'DELETE' and not exists (select 1 from public.workspaces w where w.id = _row.workspace_id) then
    return null;
  end if;
  if tg_table_name = 'transactions' then
    _meta := jsonb_build_object('type', _row.type);
  end if;
  insert into public.activity_logs (workspace_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    _row.workspace_id,
    (select auth.uid()),
    tg_table_name || '.' || lower(case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end),
    tg_table_name,
    _row.id,
    _meta
  );
  return null;
end;
$$;

revoke all on function private.audit_row() from public;

-- -----------------------------------------------------------------------------
-- accounts
-- -----------------------------------------------------------------------------
create table public.accounts (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 80),
  type             public.account_type not null,
  currency         char(3) not null check (currency ~ '^[A-Z]{3}$'),
  -- Signed: negative means money owed (e.g. a credit card or loan balance).
  opening_balance  numeric(19, 4) not null default 0,
  opening_date     date not null default current_date,
  include_in_total boolean not null default true,
  color            text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order       integer not null default 0,
  archived_at      timestamptz,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, workspace_id)
);

create unique index accounts_unique_active_name
  on public.accounts (workspace_id, lower(btrim(name))) where archived_at is null;
create index accounts_workspace_idx on public.accounts (workspace_id);

create trigger accounts_set_updated_at before update on public.accounts
  for each row execute function private.set_updated_at();
create trigger accounts_prevent_workspace_change before update on public.accounts
  for each row execute function private.prevent_workspace_change();
create trigger accounts_stamp_created_by before insert or update on public.accounts
  for each row execute function private.stamp_created_by();

-- An account's currency is fixed once it has transactions (history would
-- otherwise silently change meaning).
create or replace function private.accounts_guard_currency()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.currency is distinct from old.currency and exists (
    select 1 from public.transactions t
    where t.account_id = old.id or t.transfer_account_id = old.id
  ) then
    raise exception 'the currency of an account with transactions cannot be changed'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- categories
-- -----------------------------------------------------------------------------
create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  kind          public.category_kind not null,
  treatment     public.report_treatment not null default 'normal',
  icon          text check (icon is null or icon ~ '^[a-z0-9-]{1,40}$'),
  color         text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order    integer not null default 0,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, workspace_id),
  -- owner_drawing only makes sense for money going out, owner_contribution in.
  check (not (treatment = 'owner_drawing' and kind <> 'expense')),
  check (not (treatment = 'owner_contribution' and kind <> 'income'))
);

create unique index categories_unique_name
  on public.categories (workspace_id, kind, lower(btrim(name)));
create index categories_workspace_idx on public.categories (workspace_id);

create trigger categories_set_updated_at before update on public.categories
  for each row execute function private.set_updated_at();
create trigger categories_prevent_workspace_change before update on public.categories
  for each row execute function private.prevent_workspace_change();

-- A category's kind can't change once used (income would become expense).
create or replace function private.categories_guard_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind is distinct from old.kind and (
    exists (select 1 from public.transactions t where t.category_id = old.id)
    or exists (select 1 from public.recurring_transactions r where r.category_id = old.id)
    or exists (select 1 from public.budgets b where b.category_id = old.id)
  ) then
    raise exception 'the type of a category that is in use cannot be changed'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- tags
-- -----------------------------------------------------------------------------
create table public.tags (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 40),
  created_at    timestamptz not null default now(),
  unique (id, workspace_id)
);

create unique index tags_unique_name on public.tags (workspace_id, lower(btrim(name)));

create trigger tags_prevent_workspace_change before update on public.tags
  for each row execute function private.prevent_workspace_change();

-- -----------------------------------------------------------------------------
-- recurring_transactions (templates)
-- -----------------------------------------------------------------------------
create table public.recurring_transactions (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references public.workspaces (id) on delete cascade,
  type                 public.transaction_type not null,
  account_id           uuid not null,
  transfer_account_id  uuid,
  category_id          uuid,
  amount               numeric(19, 4) not null check (amount > 0),
  transfer_amount      numeric(19, 4) check (transfer_amount is null or transfer_amount > 0),
  description          text not null check (char_length(btrim(description)) between 1 and 200),
  notes                text check (notes is null or char_length(notes) <= 2000),
  frequency            public.recurrence_frequency not null,
  interval_count       integer not null default 1 check (interval_count between 1 and 365),
  start_date           date not null,
  end_date             date,
  -- Occurrences are always start_date + n * step (never chained from the
  -- previous date), so "31st of every month" stays on month-end, not drifting.
  occurrences_done     integer not null default 0 check (occurrences_done >= 0),
  next_due_date        date,
  paused               boolean not null default false,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (account_id, workspace_id) references public.accounts (id, workspace_id) on delete cascade,
  foreign key (transfer_account_id, workspace_id) references public.accounts (id, workspace_id) on delete cascade,
  foreign key (category_id, workspace_id) references public.categories (id, workspace_id),
  check (end_date is null or end_date >= start_date),
  check (
    (type = 'transfer' and transfer_account_id is not null and transfer_account_id <> account_id and category_id is null)
    or (type <> 'transfer' and transfer_account_id is null and transfer_amount is null)
  )
);

create index recurring_workspace_due_idx on public.recurring_transactions (workspace_id, next_due_date);
create index recurring_account_idx on public.recurring_transactions (account_id);
create index recurring_transfer_account_idx on public.recurring_transactions (transfer_account_id);
create index recurring_category_idx on public.recurring_transactions (category_id);

create trigger recurring_set_updated_at before update on public.recurring_transactions
  for each row execute function private.set_updated_at();
create trigger recurring_prevent_workspace_change before update on public.recurring_transactions
  for each row execute function private.prevent_workspace_change();
create trigger recurring_stamp_created_by before insert or update on public.recurring_transactions
  for each row execute function private.stamp_created_by();

-- n-th occurrence date (0-based) of a schedule.
create or replace function public.recurrence_date(
  _start date,
  _frequency public.recurrence_frequency,
  _interval integer,
  _n integer
)
returns date
language sql
immutable
set search_path = ''
as $$
  select case _frequency
    when 'daily'   then _start + (_n * _interval)
    when 'weekly'  then _start + (_n * _interval * 7)
    when 'monthly' then (_start + make_interval(months => _n * _interval))::date
    when 'yearly'  then (_start + make_interval(years => _n * _interval))::date
  end;
$$;

-- -----------------------------------------------------------------------------
-- transactions
-- -----------------------------------------------------------------------------
create table public.transactions (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references public.workspaces (id) on delete cascade,
  type                 public.transaction_type not null,
  account_id           uuid not null,
  transfer_account_id  uuid,
  category_id          uuid,
  amount               numeric(19, 4) not null check (amount > 0),
  -- Set by trigger from the account. Never trusted from the client.
  currency             char(3) not null check (currency ~ '^[A-Z]{3}$'),
  -- Transfers: amount that arrives in the destination account (equals
  -- `amount` when both accounts share a currency).
  transfer_amount      numeric(19, 4) check (transfer_amount is null or transfer_amount > 0),
  date                 date not null,
  description          text not null check (char_length(btrim(description)) between 1 and 200),
  notes                text check (notes is null or char_length(notes) <= 2000),
  recurring_id         uuid,
  occurrence_date      date,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, workspace_id),
  -- RESTRICT: an account or category with history can't be deleted (archive it).
  foreign key (account_id, workspace_id) references public.accounts (id, workspace_id) on delete restrict,
  foreign key (transfer_account_id, workspace_id) references public.accounts (id, workspace_id) on delete restrict,
  foreign key (category_id, workspace_id) references public.categories (id, workspace_id) on delete restrict,
  -- Deleting a recurring template keeps the transactions it created.
  foreign key (recurring_id, workspace_id) references public.recurring_transactions (id, workspace_id)
    on delete set null (recurring_id),
  check (
    (type = 'transfer' and transfer_account_id is not null and transfer_account_id <> account_id
       and category_id is null and transfer_amount is not null)
    or (type <> 'transfer' and transfer_account_id is null and transfer_amount is null)
  ),
  check (date between date '1970-01-01' and date '2200-12-31')
);

-- A recurring template can create each occurrence at most once.
create unique index transactions_recurring_occurrence_uidx
  on public.transactions (recurring_id, occurrence_date)
  where recurring_id is not null;

create index transactions_workspace_date_idx on public.transactions (workspace_id, date desc, created_at desc);
create index transactions_account_idx on public.transactions (account_id, date);
create index transactions_transfer_account_idx on public.transactions (transfer_account_id, date)
  where transfer_account_id is not null;
create index transactions_category_idx on public.transactions (category_id);

create trigger transactions_set_updated_at before update on public.transactions
  for each row execute function private.set_updated_at();
create trigger transactions_prevent_workspace_change before update on public.transactions
  for each row execute function private.prevent_workspace_change();
create trigger transactions_stamp_created_by before insert or update on public.transactions
  for each row execute function private.stamp_created_by();

-- Validates a transaction (or recurring template) against its accounts and
-- category. Shared by both tables.
create or replace function private.validate_money_row()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _src public.accounts;
  _dst public.accounts;
  _cat public.categories;
  _is_new_account boolean;
begin
  select * into _src from public.accounts a where a.id = new.account_id;
  if not found then
    raise exception 'account not found' using errcode = 'foreign_key_violation';
  end if;

  _is_new_account := tg_op = 'INSERT' or new.account_id is distinct from old.account_id
                     or new.transfer_account_id is distinct from old.transfer_account_id;

  if _is_new_account and _src.archived_at is not null then
    raise exception 'this account is archived' using errcode = 'check_violation';
  end if;

  if tg_table_name = 'transactions' then
    new.currency := _src.currency;
  end if;

  if new.type = 'transfer' then
    select * into _dst from public.accounts a where a.id = new.transfer_account_id;
    if not found then
      raise exception 'destination account not found' using errcode = 'foreign_key_violation';
    end if;
    if _is_new_account and _dst.archived_at is not null then
      raise exception 'the destination account is archived' using errcode = 'check_violation';
    end if;
    if _dst.currency = _src.currency then
      new.transfer_amount := new.amount;
    elsif new.transfer_amount is null then
      raise exception 'enter the amount received in % for a transfer between currencies', _dst.currency
        using errcode = 'check_violation';
    end if;
  elsif new.category_id is not null then
    select * into _cat from public.categories c where c.id = new.category_id;
    if _cat.kind::text <> new.type::text then
      raise exception 'a % transaction needs a % category', new.type, new.type
        using errcode = 'check_violation';
    end if;
    if (tg_op = 'INSERT' or new.category_id is distinct from old.category_id) and _cat.archived_at is not null then
      raise exception 'this category is archived' using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

create trigger transactions_validate before insert or update on public.transactions
  for each row execute function private.validate_money_row();
create trigger recurring_validate before insert or update on public.recurring_transactions
  for each row execute function private.validate_money_row();

create trigger accounts_guard_currency before update on public.accounts
  for each row execute function private.accounts_guard_currency();
create trigger categories_guard_kind before update on public.categories
  for each row execute function private.categories_guard_kind();

-- Keep next_due_date consistent with the schedule.
create or replace function private.recurring_compute_next()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _next date;
begin
  _next := public.recurrence_date(new.start_date, new.frequency, new.interval_count, new.occurrences_done);
  new.next_due_date := case when new.end_date is not null and _next > new.end_date then null else _next end;
  return new;
end;
$$;

create trigger recurring_compute_next before insert or update on public.recurring_transactions
  for each row execute function private.recurring_compute_next();

-- -----------------------------------------------------------------------------
-- transaction_tags
-- -----------------------------------------------------------------------------
create table public.transaction_tags (
  transaction_id  uuid not null,
  tag_id          uuid not null,
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  primary key (transaction_id, tag_id),
  foreign key (transaction_id, workspace_id) references public.transactions (id, workspace_id) on delete cascade,
  foreign key (tag_id, workspace_id) references public.tags (id, workspace_id) on delete cascade
);

create index transaction_tags_tag_idx on public.transaction_tags (tag_id);

-- -----------------------------------------------------------------------------
-- budgets: standing monthly limits. category_id null = total spending limit.
-- Budgets are in the workspace's base currency.
-- -----------------------------------------------------------------------------
create table public.budgets (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  category_id   uuid,
  amount        numeric(19, 4) not null check (amount > 0),
  alert_percent integer not null default 80 check (alert_percent between 1 and 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (category_id, workspace_id) references public.categories (id, workspace_id) on delete cascade,
  unique nulls not distinct (workspace_id, category_id)
);

create index budgets_category_idx on public.budgets (category_id);

create trigger budgets_set_updated_at before update on public.budgets
  for each row execute function private.set_updated_at();
create trigger budgets_prevent_workspace_change before update on public.budgets
  for each row execute function private.prevent_workspace_change();

create or replace function private.budgets_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.categories c where c.id = new.category_id and c.kind = 'expense'
  ) then
    raise exception 'budgets can only be set for expense categories' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger budgets_validate before insert or update on public.budgets
  for each row execute function private.budgets_validate();

-- -----------------------------------------------------------------------------
-- Audit triggers
-- -----------------------------------------------------------------------------
create trigger accounts_audit after insert or update or delete on public.accounts
  for each row execute function private.audit_row();
create trigger categories_audit after insert or update or delete on public.categories
  for each row execute function private.audit_row();
create trigger transactions_audit after insert or update or delete on public.transactions
  for each row execute function private.audit_row();
create trigger recurring_audit after insert or update or delete on public.recurring_transactions
  for each row execute function private.audit_row();
create trigger budgets_audit after insert or update or delete on public.budgets
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- Default categories for every workspace
-- -----------------------------------------------------------------------------
create or replace function private.seed_default_categories(_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _kind public.workspace_kind;
begin
  select w.kind into _kind from public.workspaces w where w.id = _workspace_id;

  if _kind = 'business' then
    insert into public.categories (workspace_id, name, kind, treatment, icon, color, sort_order) values
      (_workspace_id, 'Sales',                  'income',  'normal',             'shopping-bag', '#17924F', 1),
      (_workspace_id, 'Service Revenue',        'income',  'normal',             'briefcase',    '#2F8F83', 2),
      (_workspace_id, 'Other Income',           'income',  'normal',             'plus-circle',  '#5B8DEF', 3),
      (_workspace_id, 'Owner Contribution',     'income',  'owner_contribution', 'arrow-down-left', '#8E8E99', 4),
      (_workspace_id, 'Cost of Goods Sold',     'expense', 'normal',             'package',      '#E45D29', 1),
      (_workspace_id, 'Rent',                   'expense', 'normal',             'home',         '#C2410C', 2),
      (_workspace_id, 'Utilities',              'expense', 'normal',             'zap',          '#D97706', 3),
      (_workspace_id, 'Salaries & Wages',       'expense', 'normal',             'users',        '#7C3AED', 4),
      (_workspace_id, 'Marketing',              'expense', 'normal',             'megaphone',    '#DB2777', 5),
      (_workspace_id, 'Software & Subscriptions','expense','normal',             'monitor',      '#2563EB', 6),
      (_workspace_id, 'Equipment',              'expense', 'normal',             'wrench',       '#0891B2', 7),
      (_workspace_id, 'Professional Fees',      'expense', 'normal',             'scale',        '#4F46E5', 8),
      (_workspace_id, 'Transport & Travel',     'expense', 'normal',             'car',          '#0D9488', 9),
      (_workspace_id, 'Bank Charges',           'expense', 'normal',             'landmark',     '#64748B', 10),
      (_workspace_id, 'Office Supplies',        'expense', 'normal',             'paperclip',    '#A16207', 11),
      (_workspace_id, 'Other Business Expenses','expense', 'normal',             'circle-dot',   '#9A9AA3', 12),
      (_workspace_id, 'Owner Drawings',         'expense', 'owner_drawing',      'arrow-up-right', '#8E8E99', 13);
  else
    insert into public.categories (workspace_id, name, kind, treatment, icon, color, sort_order) values
      (_workspace_id, 'Salary',             'income',  'normal',   'wallet',        '#17924F', 1),
      (_workspace_id, 'Bonus',              'income',  'normal',   'gift',          '#2F8F83', 2),
      (_workspace_id, 'Freelance',          'income',  'normal',   'briefcase',     '#5B8DEF', 3),
      (_workspace_id, 'Investment Income',  'income',  'normal',   'trending-up',   '#0891B2', 4),
      (_workspace_id, 'Other Income',       'income',  'normal',   'plus-circle',   '#7C3AED', 5),
      (_workspace_id, 'From Business',      'income',  'excluded', 'arrow-down-left', '#8E8E99', 6),
      (_workspace_id, 'Food & Drinks',      'expense', 'normal',   'utensils',      '#E45D29', 1),
      (_workspace_id, 'Groceries',          'expense', 'normal',   'shopping-cart', '#D97706', 2),
      (_workspace_id, 'Transportation',     'expense', 'normal',   'car',           '#0D9488', 3),
      (_workspace_id, 'Shopping',           'expense', 'normal',   'shopping-bag',  '#DB2777', 4),
      (_workspace_id, 'Bills & Utilities',  'expense', 'normal',   'zap',           '#2563EB', 5),
      (_workspace_id, 'Housing',            'expense', 'normal',   'home',          '#C2410C', 6),
      (_workspace_id, 'Healthcare',         'expense', 'normal',   'heart-pulse',   '#DC2626', 7),
      (_workspace_id, 'Education',          'expense', 'normal',   'graduation-cap','#4F46E5', 8),
      (_workspace_id, 'Insurance',          'expense', 'normal',   'shield',        '#0891B2', 9),
      (_workspace_id, 'Travel',             'expense', 'normal',   'plane',         '#7C3AED', 10),
      (_workspace_id, 'Entertainment',      'expense', 'normal',   'clapperboard',  '#A21CAF', 11),
      (_workspace_id, 'Zakat & Charity',    'expense', 'normal',   'hand-heart',    '#17924F', 12),
      (_workspace_id, 'Business Expenses',  'expense', 'normal',   'briefcase',     '#64748B', 13),
      (_workspace_id, 'Other',              'expense', 'normal',   'circle-dot',    '#9A9AA3', 14);
  end if;
end;
$$;

revoke all on function private.seed_default_categories(uuid) from public;

create or replace function private.workspaces_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seed_default_categories(new.id);
  return null;
end;
$$;

revoke all on function private.workspaces_after_insert() from public;

create trigger workspaces_seed_categories after insert on public.workspaces
  for each row execute function private.workspaces_after_insert();

-- Existing workspaces created before this migration.
select private.seed_default_categories(w.id)
from public.workspaces w
where not exists (select 1 from public.categories c where c.workspace_id = w.id);

-- -----------------------------------------------------------------------------
-- Balances & summaries.
-- All run with the CALLER's permissions (security invoker), so RLS applies:
-- they can only ever see rows the caller can already read.
-- -----------------------------------------------------------------------------

-- Every money movement as a signed entry per account (the "ledger").
create view public.account_ledger
with (security_invoker = true)
as
  select t.workspace_id, t.account_id, t.id as transaction_id, t.date,
         case t.type when 'income' then t.amount else -t.amount end as delta
  from public.transactions t
  union all
  select t.workspace_id, t.transfer_account_id, t.id, t.date, t.transfer_amount
  from public.transactions t
  where t.type = 'transfer';

create view public.account_balances
with (security_invoker = true)
as
  select a.id as account_id,
         a.workspace_id,
         a.currency,
         a.opening_balance,
         a.opening_balance + coalesce(sum(l.delta), 0) as balance,
         count(l.transaction_id) as transaction_count
  from public.accounts a
  left join public.account_ledger l on l.account_id = a.id
  group by a.id;

-- Income/expense totals for a period, per currency. Transfers are excluded by
-- construction; owner drawings/contributions are reported separately.
create or replace function public.period_summary(_workspace_id uuid, _from date, _to date)
returns table (
  currency            char(3),
  income              numeric,
  expense             numeric,
  net                 numeric,
  owner_drawings      numeric,
  owner_contributions numeric,
  transaction_count   bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.currency,
         coalesce(sum(t.amount) filter (where t.type = 'income'  and coalesce(c.treatment, 'normal') = 'normal'), 0),
         coalesce(sum(t.amount) filter (where t.type = 'expense' and coalesce(c.treatment, 'normal') = 'normal'), 0),
         coalesce(sum(t.amount) filter (where t.type = 'income'  and coalesce(c.treatment, 'normal') = 'normal'), 0)
           - coalesce(sum(t.amount) filter (where t.type = 'expense' and coalesce(c.treatment, 'normal') = 'normal'), 0),
         coalesce(sum(t.amount) filter (where c.treatment = 'owner_drawing'), 0),
         coalesce(sum(t.amount) filter (where c.treatment = 'owner_contribution'), 0),
         count(*)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.workspace_id = _workspace_id
    and t.date between _from and _to
    and t.type <> 'transfer'
  group by t.currency
  order by t.currency;
$$;

-- Month-by-month income and expense (normal treatment only), per currency.
create or replace function public.monthly_totals(_workspace_id uuid, _from date, _to date)
returns table (month date, currency char(3), income numeric, expense numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select date_trunc('month', t.date)::date,
         t.currency,
         coalesce(sum(t.amount) filter (where t.type = 'income'), 0),
         coalesce(sum(t.amount) filter (where t.type = 'expense'), 0)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.workspace_id = _workspace_id
    and t.date between _from and _to
    and t.type <> 'transfer'
    and coalesce(c.treatment, 'normal') = 'normal'
  group by 1, 2
  order by 1, 2;
$$;

-- Totals per category for a period (normal treatment only).
create or replace function public.category_totals(
  _workspace_id uuid, _from date, _to date, _kind public.category_kind
)
returns table (category_id uuid, name text, color text, icon text, currency char(3), total numeric, transaction_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, coalesce(c.name, 'Uncategorised'), c.color, c.icon, t.currency, sum(t.amount), count(*)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.workspace_id = _workspace_id
    and t.date between _from and _to
    and t.type::text = _kind::text
    and coalesce(c.treatment, 'normal') = 'normal'
  group by c.id, c.name, c.color, c.icon, t.currency
  order by sum(t.amount) desc;
$$;

-- Budget progress for one month, in the workspace base currency.
create or replace function public.budget_progress(_workspace_id uuid, _month date)
returns table (
  budget_id     uuid,
  category_id   uuid,
  category_name text,
  color         text,
  icon          text,
  amount        numeric,
  spent         numeric,
  remaining     numeric,
  percent       numeric,
  alert_percent integer,
  currency      char(3)
)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select date_trunc('month', _month)::date as m_from,
           (date_trunc('month', _month) + interval '1 month - 1 day')::date as m_to
  ),
  ws as (select w.base_currency from public.workspaces w where w.id = _workspace_id),
  spend as (
    select t.category_id, sum(t.amount) as total
    from public.transactions t
    left join public.categories c on c.id = t.category_id
    cross join bounds b
    cross join ws
    where t.workspace_id = _workspace_id
      and t.type = 'expense'
      and t.currency = ws.base_currency
      and coalesce(c.treatment, 'normal') = 'normal'
      and t.date between b.m_from and b.m_to
    group by t.category_id
  )
  select b.id,
         b.category_id,
         case when b.category_id is null then 'Total spending' else c.name end,
         c.color,
         c.icon,
         b.amount,
         coalesce(s.spent, 0),
         b.amount - coalesce(s.spent, 0),
         round(coalesce(s.spent, 0) * 100 / b.amount, 1),
         b.alert_percent,
         (select base_currency from ws)
  from public.budgets b
  left join public.categories c on c.id = b.category_id
  left join lateral (
    select case when b.category_id is null then (select sum(total) from spend)
                else (select total from spend where spend.category_id = b.category_id) end as spent
  ) s on true
  where b.workspace_id = _workspace_id
  order by b.category_id is not null, c.sort_order, c.name;
$$;

-- -----------------------------------------------------------------------------
-- Recurring: record due occurrences / skip one.
-- SECURITY INVOKER: inserts go through the same RLS + validation as any other
-- transaction. The unique (recurring_id, occurrence_date) index makes these
-- safe to call twice — a duplicate is impossible.
-- -----------------------------------------------------------------------------
create or replace function public.post_recurring(_recurring_id uuid, _through date default current_date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  _r public.recurring_transactions;
  _date date;
  _posted integer := 0;
begin
  select * into _r from public.recurring_transactions r where r.id = _recurring_id for update;
  if not found then
    raise exception 'recurring transaction not found' using errcode = 'no_data_found';
  end if;
  if not private.can_edit_workspace(_r.workspace_id) then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  loop
    _date := public.recurrence_date(_r.start_date, _r.frequency, _r.interval_count, _r.occurrences_done);
    exit when _date > _through or (_r.end_date is not null and _date > _r.end_date) or _posted >= 366;

    insert into public.transactions (
      workspace_id, type, account_id, transfer_account_id, category_id, amount, currency,
      transfer_amount, date, description, notes, recurring_id, occurrence_date
    ) values (
      _r.workspace_id, _r.type, _r.account_id, _r.transfer_account_id, _r.category_id, _r.amount, 'XXX',
      _r.transfer_amount, _date, _r.description, _r.notes, _r.id, _date
    )
    on conflict (recurring_id, occurrence_date) where recurring_id is not null do nothing;

    if found then _posted := _posted + 1; end if;
    _r.occurrences_done := _r.occurrences_done + 1;
  end loop;

  update public.recurring_transactions r
     set occurrences_done = _r.occurrences_done
   where r.id = _r.id;

  return _posted;
end;
$$;

create or replace function public.skip_recurring(_recurring_id uuid)
returns date
language plpgsql
security invoker
set search_path = ''
as $$
declare
  _r public.recurring_transactions;
begin
  select * into _r from public.recurring_transactions r where r.id = _recurring_id for update;
  if not found then
    raise exception 'recurring transaction not found' using errcode = 'no_data_found';
  end if;
  if _r.next_due_date is null then
    raise exception 'this schedule has ended' using errcode = 'check_violation';
  end if;
  update public.recurring_transactions r
     set occurrences_done = r.occurrences_done + 1
   where r.id = _recurring_id
  returning next_due_date into _r.next_due_date;
  return _r.next_due_date;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tags: replace a transaction's tags by name in one atomic call (creates any
-- new tag names in the transaction's workspace). SECURITY INVOKER → RLS applies.
-- -----------------------------------------------------------------------------
create or replace function public.set_transaction_tags(_transaction_id uuid, _names text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  _ws uuid;
  _clean text[];
begin
  select t.workspace_id into _ws from public.transactions t where t.id = _transaction_id;
  if _ws is null then
    raise exception 'transaction not found' using errcode = 'no_data_found';
  end if;

  -- One entry per case-insensitive name (first spelling wins).
  select coalesce(array_agg(n order by ord), '{}') into _clean
  from (
    select distinct on (lower(n)) n, ord
    from (select left(btrim(x), 40) as n, ord
          from unnest(coalesce(_names, '{}')) with ordinality as u(x, ord)) s
    where n <> ''
    order by lower(n), ord
  ) d;
  if cardinality(_clean) > 20 then
    raise exception 'a transaction can have at most 20 tags' using errcode = 'check_violation';
  end if;

  insert into public.tags (workspace_id, name)
  select _ws, n from unnest(_clean) n
  where not exists (
    select 1 from public.tags g where g.workspace_id = _ws and lower(btrim(g.name)) = lower(n)
  );

  delete from public.transaction_tags tt where tt.transaction_id = _transaction_id;
  insert into public.transaction_tags (transaction_id, tag_id, workspace_id)
  select _transaction_id, g.id, _ws
  from public.tags g
  where g.workspace_id = _ws and lower(btrim(g.name)) in (select lower(n) from unnest(_clean) n);
end;
$$;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on public.accounts, public.categories, public.tags, public.transactions,
              public.transaction_tags, public.recurring_transactions, public.budgets,
              public.account_ledger, public.account_balances
  from anon, authenticated;

grant select, insert, update, delete on public.accounts, public.categories, public.tags,
  public.transactions, public.transaction_tags, public.recurring_transactions, public.budgets
  to authenticated;
grant select on public.account_ledger, public.account_balances to authenticated;

revoke all on function public.period_summary(uuid, date, date) from public, anon;
revoke all on function public.monthly_totals(uuid, date, date) from public, anon;
revoke all on function public.category_totals(uuid, date, date, public.category_kind) from public, anon;
revoke all on function public.budget_progress(uuid, date) from public, anon;
revoke all on function public.post_recurring(uuid, date) from public, anon;
revoke all on function public.skip_recurring(uuid) from public, anon;
revoke all on function public.set_transaction_tags(uuid, text[]) from public, anon;
grant execute on function public.set_transaction_tags(uuid, text[]) to authenticated;
revoke all on function public.recurrence_date(date, public.recurrence_frequency, integer, integer) from public, anon;
grant execute on function public.period_summary(uuid, date, date) to authenticated;
grant execute on function public.monthly_totals(uuid, date, date) to authenticated;
grant execute on function public.category_totals(uuid, date, date, public.category_kind) to authenticated;
grant execute on function public.budget_progress(uuid, date) to authenticated;
grant execute on function public.post_recurring(uuid, date) to authenticated;
grant execute on function public.skip_recurring(uuid) to authenticated;
grant execute on function public.recurrence_date(date, public.recurrence_frequency, integer, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security: members read, owners/admins/editors write.
-- -----------------------------------------------------------------------------
alter table public.accounts               enable row level security;
alter table public.categories             enable row level security;
alter table public.tags                   enable row level security;
alter table public.transactions           enable row level security;
alter table public.transaction_tags       enable row level security;
alter table public.recurring_transactions enable row level security;
alter table public.budgets                enable row level security;

do $$
declare
  _t text;
begin
  foreach _t in array array['accounts', 'categories', 'tags', 'transactions',
                            'transaction_tags', 'recurring_transactions', 'budgets']
  loop
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated
         using (private.is_workspace_member(workspace_id))', _t);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated
         with check (private.can_edit_workspace(workspace_id))', _t);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated
         using (private.can_edit_workspace(workspace_id))
         with check (private.can_edit_workspace(workspace_id))', _t);
    execute format(
      'create policy %1$s_delete on public.%1$I for delete to authenticated
         using (private.can_edit_workspace(workspace_id))', _t);
  end loop;
end;
$$;
