-- =============================================================================
-- RULL Phase 4: reports and exports
--
-- * Report datasets are computed in SQL from real rows (security invoker, so
--   RLS applies exactly as for the tables they read). All amounts are RM.
-- * Exports are recorded in the activity log (which report, format, period;
--   never amounts).
-- =============================================================================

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
         sum(t.amount),
         count(*)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.workspace_id = _workspace_id
    and t.date between _from and _to
    and t.type <> 'transfer'
  group by t.type, coalesce(c.treatment, 'normal'::public.report_treatment), c.id, c.name, c.color, c.icon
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
    select t.transfer_account_id, t.date, 0, 0, t.amount, 0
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
  select a.id, a.name, a.type, a.archived_at is not null,
         a.opening_balance + coalesce(g.before, 0),
         coalesce(g.m_in, 0), coalesce(g.m_out, 0), coalesce(g.t_in, 0), coalesce(g.t_out, 0),
         a.opening_balance + coalesce(g.before, 0) + coalesce(g.m_in, 0) - coalesce(g.m_out, 0)
           + coalesce(g.t_in, 0) - coalesce(g.t_out, 0),
         coalesce(g.n, 0)
  from public.accounts a
  left join agg g on g.acc = a.id
  where a.workspace_id = _workspace_id
    and (a.archived_at is null or coalesce(g.n, 0) > 0 or a.opening_balance + coalesce(g.before, 0) <> 0)
  order by a.archived_at nulls first, a.name;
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
