-- =============================================================================
-- LUMA Phase 5: Malaysian individual income tax records and estimates
--
-- * Tax data belongs to a PERSON, not a workspace: every row carries user_id
--   and only that user can see or change it (no sharing, not even with other
--   members of a workspace). A future Household workspace changes nothing here.
-- * Tax rules (rate bands, reliefs and their limits, rebates) are reference
--   data in tax_rule_sets: one immutable row per Year of Assessment and
--   version, written only by migrations, each with the official LHDN sources
--   it was checked against. The app calculates only with rule sets whose
--   status is 'verified'; anything else is shown as "not verified".
-- * The estimate is calculated in the app from these rows; nothing here
--   claims to be an official assessment.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Rule sets (read-only reference data)
-- -----------------------------------------------------------------------------
create table public.tax_rule_sets (
  id                 uuid primary key default gen_random_uuid(),
  year_of_assessment int  not null check (year_of_assessment between 2000 and 2100),
  version            int  not null default 1 check (version >= 1),
  status             text not null check (status in ('verified', 'draft', 'withdrawn')),
  -- Bands, reliefs, rebates; validated by the app (see src/features/tax/rules.ts)
  definition         jsonb not null check (jsonb_typeof(definition) = 'object'),
  -- [{ "title": ..., "url": ..., "accessed": "YYYY-MM-DD" }]
  sources            jsonb not null default '[]' check (jsonb_typeof(sources) = 'array'),
  verified_on        date,
  notes              text,
  created_at         timestamptz not null default now(),
  unique (year_of_assessment, version),
  check (status <> 'verified' or (verified_on is not null and jsonb_array_length(sources) > 0))
);

alter table public.tax_rule_sets enable row level security;
revoke all on public.tax_rule_sets from anon, authenticated;
grant select on public.tax_rule_sets to authenticated;
create policy tax_rule_sets_select on public.tax_rule_sets for select to authenticated using (true);

-- -----------------------------------------------------------------------------
-- Year of Assessment record per person
-- -----------------------------------------------------------------------------
create table public.tax_years (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year_of_assessment int  not null check (year_of_assessment between 2000 and 2100),
  residency          text not null default 'resident' check (residency in ('resident', 'non_resident')),
  marital_status     text not null default 'single' check (marital_status in ('single', 'married', 'divorced', 'widowed')),
  -- Facts some reliefs/rebates depend on; the user states them
  is_disabled        boolean not null default false,
  spouse_no_income   boolean not null default false,  -- spouse has no income / elects joint assessment
  spouse_disabled    boolean not null default false,
  -- Pinned when the year is filed, so later rule corrections never change a filed estimate
  rule_set_id        uuid references public.tax_rule_sets (id) on delete restrict,
  status             text not null default 'draft' check (status in ('draft', 'filed')),
  filed_on           date,
  notes              text check (notes is null or char_length(notes) <= 2000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, year_of_assessment),
  unique (id, user_id),
  check (status = 'draft' or filed_on is not null)
);

-- -----------------------------------------------------------------------------
-- Income for the year (statutory income per source, as the user determines it)
-- -----------------------------------------------------------------------------
create table public.tax_income_items (
  id                  uuid primary key default gen_random_uuid(),
  tax_year_id         uuid not null,
  user_id             uuid not null default auth.uid(),
  kind                text not null check (kind in ('employment', 'business', 'rental', 'interest', 'dividend', 'pension', 'other')),
  description         text not null check (char_length(btrim(description)) between 1 and 120),
  amount              numeric(19, 4) not null check (amount >= 0 and amount < 1e15),
  -- When the figure was taken from a LUMA business workspace (for reference only)
  source_workspace_id uuid references public.workspaces (id) on delete set null,
  source_from         date,
  source_to           date,
  notes               text check (notes is null or char_length(notes) <= 1000),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (tax_year_id, user_id) references public.tax_years (id, user_id) on delete cascade
);
create index tax_income_items_year_idx on public.tax_income_items (tax_year_id);

-- -----------------------------------------------------------------------------
-- Relief and deduction claims. relief_code refers to a code in the rule set.
-- Several lines may share a code (e.g. one per receipt); the engine adds them
-- up and applies the limits. confirmed = the user ticked that they qualify.
-- -----------------------------------------------------------------------------
create table public.tax_relief_claims (
  id           uuid primary key default gen_random_uuid(),
  tax_year_id  uuid not null,
  user_id      uuid not null default auth.uid(),
  relief_code  text not null check (relief_code ~ '^[a-z0-9_]{1,40}$'),
  amount       numeric(19, 4) not null default 0 check (amount >= 0 and amount < 1e15),
  units        int check (units is null or units between 0 and 99),
  description  text check (description is null or char_length(description) <= 120),
  confirmed    boolean not null default false,
  notes        text check (notes is null or char_length(notes) <= 1000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id),
  foreign key (tax_year_id, user_id) references public.tax_years (id, user_id) on delete cascade
);
create index tax_relief_claims_year_idx on public.tax_relief_claims (tax_year_id);

-- -----------------------------------------------------------------------------
-- Tax already paid / rebatable payments
-- -----------------------------------------------------------------------------
create table public.tax_payments (
  id           uuid primary key default gen_random_uuid(),
  tax_year_id  uuid not null,
  user_id      uuid not null default auth.uid(),
  kind         text not null check (kind in ('pcb', 'instalment', 'zakat', 'other')),
  amount       numeric(19, 4) not null check (amount > 0 and amount < 1e15),
  paid_on      date check (paid_on is null or paid_on between date '2000-01-01' and date '2200-12-31'),
  reference    text check (reference is null or char_length(reference) <= 80),
  notes        text check (notes is null or char_length(notes) <= 1000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (tax_year_id, user_id) references public.tax_years (id, user_id) on delete cascade
);
create index tax_payments_year_idx on public.tax_payments (tax_year_id);

-- -----------------------------------------------------------------------------
-- Evidence: link a claim to a receipt/document from a workspace the user can
-- read. Keeps the document where it is; deleting the link never deletes it.
-- -----------------------------------------------------------------------------
create table public.tax_claim_documents (
  claim_id     uuid not null,
  user_id      uuid not null default auth.uid(),
  document_id  uuid not null,
  workspace_id uuid not null,
  created_at   timestamptz not null default now(),
  primary key (claim_id, document_id),
  foreign key (claim_id, user_id) references public.tax_relief_claims (id, user_id) on delete cascade,
  foreign key (document_id, workspace_id) references public.documents (id, workspace_id) on delete cascade
);
create index tax_claim_documents_doc_idx on public.tax_claim_documents (document_id);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create or replace function private.tax_year_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.year_of_assessment <> old.year_of_assessment then
      raise exception 'The owner and year of a tax record can''t change.' using errcode = '42501';
    end if;
  end if;
  if new.rule_set_id is not null and not exists (
    select 1 from public.tax_rule_sets r
    where r.id = new.rule_set_id and r.year_of_assessment = new.year_of_assessment and r.status = 'verified'
  ) then
    raise exception 'Only a verified rule set for the same Year of Assessment can be used.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger tax_years_guard before insert or update on public.tax_years
  for each row execute function private.tax_year_guard();

-- Children of a tax year: owner never changes; a filed year is read-only.
create or replace function private.tax_child_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _year uuid := coalesce(new.tax_year_id, old.tax_year_id);
begin
  if tg_op = 'UPDATE' and (new.user_id <> old.user_id or new.tax_year_id <> old.tax_year_id) then
    raise exception 'A tax entry can''t move to another year or person.' using errcode = '42501';
  end if;
  if exists (select 1 from public.tax_years y where y.id = _year and y.status = 'filed') then
    raise exception 'This Year of Assessment is marked as filed. Reopen it to make changes.' using errcode = '55000';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger tax_income_items_guard before insert or update or delete on public.tax_income_items
  for each row execute function private.tax_child_guard();
create trigger tax_relief_claims_guard before insert or update or delete on public.tax_relief_claims
  for each row execute function private.tax_child_guard();
create trigger tax_payments_guard before insert or update or delete on public.tax_payments
  for each row execute function private.tax_child_guard();

-- Only a business workspace the user can read may be cited as an income source.
create or replace function private.tax_income_source_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source_workspace_id is not null and not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = new.source_workspace_id and m.user_id = new.user_id
  ) then
    raise exception 'You can only use figures from your own workspaces.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger tax_income_items_source before insert or update on public.tax_income_items
  for each row execute function private.tax_income_source_guard();

create trigger tax_years_set_updated_at before update on public.tax_years
  for each row execute function private.set_updated_at();
create trigger tax_income_items_set_updated_at before update on public.tax_income_items
  for each row execute function private.set_updated_at();
create trigger tax_relief_claims_set_updated_at before update on public.tax_relief_claims
  for each row execute function private.set_updated_at();
create trigger tax_payments_set_updated_at before update on public.tax_payments
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Row level security: owner only
-- -----------------------------------------------------------------------------
alter table public.tax_years enable row level security;
alter table public.tax_income_items enable row level security;
alter table public.tax_relief_claims enable row level security;
alter table public.tax_payments enable row level security;
alter table public.tax_claim_documents enable row level security;

revoke all on public.tax_years, public.tax_income_items, public.tax_relief_claims, public.tax_payments, public.tax_claim_documents from anon, authenticated;

grant select, insert, delete on public.tax_years to authenticated;
grant update (residency, marital_status, is_disabled, spouse_no_income, spouse_disabled, rule_set_id, status, filed_on, notes) on public.tax_years to authenticated;
grant select, insert, delete on public.tax_income_items to authenticated;
grant update (kind, description, amount, source_workspace_id, source_from, source_to, notes) on public.tax_income_items to authenticated;
grant select, insert, delete on public.tax_relief_claims to authenticated;
grant update (amount, units, description, confirmed, notes) on public.tax_relief_claims to authenticated;
grant select, insert, delete on public.tax_payments to authenticated;
grant update (kind, amount, paid_on, reference, notes) on public.tax_payments to authenticated;
grant select, insert, delete on public.tax_claim_documents to authenticated;

create policy tax_years_owner on public.tax_years for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tax_income_items_owner on public.tax_income_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tax_relief_claims_owner on public.tax_relief_claims for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tax_payments_owner on public.tax_payments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Evidence links: own claim AND a document in a workspace the user belongs to.
create policy tax_claim_documents_select on public.tax_claim_documents for select to authenticated
  using (user_id = (select auth.uid()) and private.is_workspace_member(workspace_id));
create policy tax_claim_documents_insert on public.tax_claim_documents for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_workspace_member(workspace_id));
create policy tax_claim_documents_delete on public.tax_claim_documents for delete to authenticated
  using (user_id = (select auth.uid()));
