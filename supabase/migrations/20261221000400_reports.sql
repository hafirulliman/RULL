-- =============================================================================
-- RULL Phase 4: reports, exports and user-entered exchange rates
--
-- * Report datasets are computed in SQL from real rows (security invoker, so
--   RLS applies exactly as for the tables they read).
-- * Nothing is converted between currencies here. exchange_rates holds rates
--   the user typed in; the app only applies them when the user asks for a
--   combined view, and always shows which rate it used.
-- * Exports are recorded in the activity log (which report, format, period;
--   never amounts).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- exchange_rates: "1 unit of <currency> = <rate> units of the base currency"
-- -----------------------------------------------------------------------------
create table public.exchange_rates (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  currency       char(3) not null check (currency ~ '^[A-Z]{3}$'),
  rate           numeric(20, 10) not null check (rate > 0 and rate < 1000000000),
  effective_date date not null default current_date check (effective_date between date '1900-01-01' and date '2200-12-31'),
  note           text check (note is null or char_length(note) <= 200),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (workspace_id, currency, effective_date)
);

create index exchange_rates_lookup_idx on public.exchange_rates (workspace_id, currency, effective_date desc);

create or replace function private.validate_exchange_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.currency = (select w.base_currency from public.workspaces w where w.id = new.workspace_id) then
    raise exception 'The base currency doesn''t need an exchange rate.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger exchange_rates_validate before insert or update on public.exchange_rates
  for each row execute function private.validate_exchange_rate();
create trigger exchange_rates_set_updated_at before update on public.exchange_rates
  for each row execute function private.set_updated_at();
create trigger exchange_rates_prevent_workspace_change before update on public.exchange_rates
  for each row execute function private.prevent_workspace_change();
create trigger exchange_rates_stamp_created_by before insert on public.exchange_rates
  for each row execute function private.stamp_created_by();
create trigger exchange_rates_audit after insert or update or delete on public.exchange_rates
  for each row execute function private.audit_row();

alter table public.exchange_rates enable row level security;
revoke all on public.exchange_rates from anon, authenticated;
grant select, insert, delete on public.exchange_rates to authenticated;
grant update (rate, effective_date, note) on public.exchange_rates to authenticated;

create policy exchange_rates_select on public.exchange_rates for select to authenticated
  using (private.is_workspace_member(workspace_id));
create policy exchange_rates_insert on public.exchange_rates for insert to authenticated
  with check (private.can_edit_workspace(workspace_id));
create policy exchange_rates_update on public.exchange_rates for update to authenticated
  using (private.can_edit_workspace(workspace_id)) with check (private.can_edit_workspace(workspace_id));
create policy exchange_rates_delete on public.exchange_rates for delete to authenticated
  using (private.can_edit_workspace(workspace_id));

-- -----------------------------------------------------------------------------
-- report_lines: income and expense per category and treatment (no transfers)
-- The app builds the profit & loss / income statement from these lines:
--   normal income − normal expenses = profit (business) / net (personal)
--   owner_contribution / owner_drawing shown separately, never in profit
--   excluded shown as "not counted"
-- -----------------------------------------------------------------------------
create or replace function public.report_lines(_workspace_id uuid, _from date, _to date)
returns table (
  type              public.transaction_type,
  treatment         public.report_treatment,
  category_id       uuid,
  name              text,
  color             text,
  icon              text,
  currency          char(3),
  total             numeric,
  transaction_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.type,
         coalesce(c.treatment, 'normal'::public.report_treatment),
         c.id,
         coalesce(c.name, 'Uncategorised'),
         c.color,
         c.icon,
         t.currency,
         sum(t.amount),
         count(*)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.workspace_id = _workspace_id
    and t.date between _from and _to
    and t.type <> 'transfer'
  group by t.type, coalesce(c.treatment, 'normal'::public.report_treatment), c.id, c.name, c.color, c.icon, t.currency
  order by t.type, sum(t.amount) desc;
$$;

-- -----------------------------------------------------------------------------
-- report_account_activity: cash flow per account for a period
--   opening  = opening balance + all movements before _from
--   closing  = opening + money in − money out + transfers in − transfers out
-- Money in/out here is ALL income/expense (cash moved), whatever the
-- category treatment; the profit & loss applies treatments.
-- -----------------------------------------------------------------------------
create or replace function public.report_account_activity(_workspace_id uuid, _from date, _to date)
returns table (
  account_id        uuid,
  name              text,
  type              public.account_type,
  currency          char(3),
  archived          boolean,
  opening           numeric,
  money_in          numeric,
  money_out         numeric,
  transfers_in      numeric,
  transfers_out     numeric,
  closing           numeric,
  transaction_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with moves as (
    -- signed effect of each transaction on each account it touches
    select t.account_id as acc, t.date,
           case when t.type = 'income' then t.amount else 0 end as m_in,
           case when t.type = 'expense' then t.amount else 0 end as m_out,
           0::numeric as t_in,
           case when t.type = 'transfer' then t.amount else 0 end as t_out
    from public.transactions t
    where t.workspace_id = _workspace_id and t.date <= _to
    union all
    select t.transfer_account_id, t.date, 0, 0, t.transfer_amount, 0
    from public.transactions t
    where t.workspace_id = _workspace_id and t.type = 'transfer' and t.date <= _to
  ),
  agg as (
    select acc,
           coalesce(sum(m_in - m_out + t_in - t_out) filter (where date < _from), 0) as before,
           coalesce(sum(m_in) filter (where date >= _from), 0) as m_in,
           coalesce(sum(m_out) filter (where date >= _from), 0) as m_out,
           coalesce(sum(t_in) filter (where date >= _from), 0) as t_in,
           coalesce(sum(t_out) filter (where date >= _from), 0) as t_out,
           count(*) filter (where date >= _from) as n
    from moves
    group by acc
  )
  select a.id, a.name, a.type, a.currency, a.archived_at is not null,
         a.opening_balance + coalesce(g.before, 0),
         coalesce(g.m_in, 0), coalesce(g.m_out, 0), coalesce(g.t_in, 0), coalesce(g.t_out, 0),
         a.opening_balance + coalesce(g.before, 0) + coalesce(g.m_in, 0) - coalesce(g.m_out, 0)
           + coalesce(g.t_in, 0) - coalesce(g.t_out, 0),
         coalesce(g.n, 0)
  from public.accounts a
  left join agg g on g.acc = a.id
  where a.workspace_id = _workspace_id
    and (a.archived_at is null or coalesce(g.n, 0) > 0 or a.opening_balance + coalesce(g.before, 0) <> 0)
  order by a.archived_at nulls first, a.currency, a.name;
$$;

-- -----------------------------------------------------------------------------
-- log_export: record that a report was exported (members only; no amounts)
-- -----------------------------------------------------------------------------
create or replace function public.log_export(_workspace_id uuid, _report text, _format text, _from date, _to date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_workspace_member(_workspace_id) then
    raise exception 'workspace not found' using errcode = 'P0002';
  end if;
  if _report not in ('profit_loss', 'cash_flow', 'monthly', 'transactions')
     or _format not in ('csv', 'xlsx', 'pdf') then
    raise exception 'unknown report or format' using errcode = '22023';
  end if;
  insert into public.activity_logs (workspace_id, actor_id, action, entity_type, metadata)
  values (_workspace_id, (select auth.uid()), 'report.exported', 'report',
          jsonb_build_object('report', _report, 'format', _format, 'from', _from, 'to', _to));
end;
$$;

revoke all on function public.report_lines(uuid, date, date) from public, anon;
revoke all on function public.report_account_activity(uuid, date, date) from public, anon;
revoke all on function public.log_export(uuid, text, text, date, date) from public, anon;
grant execute on function public.report_lines(uuid, date, date) to authenticated;
grant execute on function public.report_account_activity(uuid, date, date) to authenticated;
grant execute on function public.log_export(uuid, text, text, date, date) to authenticated;
