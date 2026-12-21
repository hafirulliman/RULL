-- =============================================================================
-- LUMA · Migration 0001 · Foundation
-- Profiles, workspaces, workspace membership, user preferences, activity log.
--
-- Security model (summary — see docs/ARCHITECTURE.md):
--   * Every financial record will belong to exactly one workspace.
--   * Access to a workspace is granted ONLY through a row in workspace_members.
--   * RLS policies call private.* helper functions that check membership for
--     the signed-in user (auth.uid()). The frontend is never trusted.
--   * A "personal" workspace can only ever have one member: its owner. This is
--     enforced by a trigger, so not even a buggy RPC can share it.
--   * Clients cannot insert workspaces/memberships directly; they go through
--     SECURITY DEFINER functions that validate the request.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Schemas
-- -----------------------------------------------------------------------------
-- `private` holds helper functions. It is NOT exposed through the Data API,
-- so these functions cannot be called directly over HTTP.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
-- Future: 'household' can be added with `alter type ... add value`.
create type public.workspace_kind as enum ('personal', 'business');
create type public.workspace_role as enum ('owner', 'admin', 'editor', 'viewer');
create type public.theme_preference as enum ('system', 'light', 'dark');

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles: one row per auth user (public-facing profile data only).
-- Email/password live in auth.users and are never copied here.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 80),
  avatar_path   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- workspaces: the container every financial record will belong to.
-- -----------------------------------------------------------------------------
create table public.workspaces (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(btrim(name)) between 1 and 80),
  kind           public.workspace_kind not null,
  -- RESTRICT: deleting a user must never silently delete financial history.
  owner_id       uuid not null references auth.users (id) on delete restrict,
  base_currency  char(3) not null default 'MYR' check (base_currency ~ '^[A-Z]{3}$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Exactly one personal workspace per user.
create unique index workspaces_one_personal_per_owner
  on public.workspaces (owner_id) where kind = 'personal';
create index workspaces_owner_id_idx on public.workspaces (owner_id);

create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function private.set_updated_at();

-- kind and owner are immutable once created.
create or replace function private.workspaces_guard_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind is distinct from old.kind then
    raise exception 'workspace kind cannot be changed' using errcode = 'check_violation';
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'workspace owner cannot be changed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger workspaces_guard_immutable
  before update on public.workspaces
  for each row execute function private.workspaces_guard_immutable();

-- -----------------------------------------------------------------------------
-- workspace_members: the ONLY source of truth for "who can access what".
-- -----------------------------------------------------------------------------
create table public.workspace_members (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          public.workspace_role not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index workspace_members_user_id_idx on public.workspace_members (user_id);

create trigger workspace_members_set_updated_at
  before update on public.workspace_members
  for each row execute function private.set_updated_at();

-- Integrity rules that hold no matter who writes the row:
--   * the workspace owner always has role 'owner', and only the owner does;
--   * a personal workspace has no members other than its owner;
--   * the owner's membership cannot be removed while the workspace exists.
create or replace function private.workspace_members_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ws public.workspaces;
begin
  if tg_op = 'DELETE' then
    select * into ws from public.workspaces w where w.id = old.workspace_id;
    -- During a cascade delete of the workspace itself, ws is not found.
    if found and ws.owner_id = old.user_id then
      raise exception 'the workspace owner cannot be removed' using errcode = 'check_violation';
    end if;
    return old;
  end if;

  select * into ws from public.workspaces w where w.id = new.workspace_id;
  if not found then
    raise exception 'workspace not found' using errcode = 'foreign_key_violation';
  end if;

  if tg_op = 'UPDATE' and (new.workspace_id <> old.workspace_id or new.user_id <> old.user_id) then
    raise exception 'membership keys cannot be changed' using errcode = 'check_violation';
  end if;

  if new.user_id = ws.owner_id and new.role <> 'owner' then
    raise exception 'the workspace owner must keep the owner role' using errcode = 'check_violation';
  end if;
  if new.user_id <> ws.owner_id and new.role = 'owner' then
    raise exception 'only the workspace owner can hold the owner role' using errcode = 'check_violation';
  end if;
  if ws.kind = 'personal' and new.user_id <> ws.owner_id then
    raise exception 'personal workspaces cannot be shared' using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger workspace_members_guard
  before insert or update or delete on public.workspace_members
  for each row execute function private.workspace_members_guard();

-- -----------------------------------------------------------------------------
-- Access helpers used by RLS policies.
-- SECURITY DEFINER so that policies on workspace_members itself do not recurse.
-- They only ever answer about the *calling* user (auth.uid()).
-- -----------------------------------------------------------------------------
create or replace function private.is_workspace_member(_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = _workspace_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.has_workspace_role(
  _workspace_id uuid,
  _roles public.workspace_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = _workspace_id
      and m.user_id = (select auth.uid())
      and m.role = any (_roles)
  );
$$;

-- Owners, admins and editors may change financial data; viewers may only read.
create or replace function private.can_edit_workspace(_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_workspace_role(
    _workspace_id, array['owner', 'admin', 'editor']::public.workspace_role[]
  );
$$;

revoke all on function private.is_workspace_member(uuid) from public;
revoke all on function private.has_workspace_role(uuid, public.workspace_role[]) from public;
revoke all on function private.can_edit_workspace(uuid) from public;
grant execute on function private.is_workspace_member(uuid) to authenticated, service_role;
grant execute on function private.has_workspace_role(uuid, public.workspace_role[]) to authenticated, service_role;
grant execute on function private.can_edit_workspace(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- user_preferences
-- -----------------------------------------------------------------------------
create table public.user_preferences (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  theme              public.theme_preference not null default 'system',
  last_workspace_id  uuid references public.workspaces (id) on delete set null,
  default_currency   char(3) not null default 'MYR' check (default_currency ~ '^[A-Z]{3}$'),
  locale             text not null default 'en-MY' check (char_length(locale) between 2 and 20),
  notifications      jsonb not null default '{}'::jsonb check (jsonb_typeof(notifications) = 'object'),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index user_preferences_last_workspace_idx on public.user_preferences (last_workspace_id);

create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- activity_logs: append-only audit trail.
-- Written only by SECURITY DEFINER functions/triggers. Must never contain
-- amounts, account numbers or other sensitive financial values in metadata.
-- -----------------------------------------------------------------------------
create table public.activity_logs (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid references public.workspaces (id) on delete cascade,
  actor_id      uuid references auth.users (id) on delete set null,
  action        text not null check (char_length(action) between 1 and 64),
  entity_type   text not null check (char_length(entity_type) between 1 and 64),
  entity_id     uuid,
  metadata      jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at    timestamptz not null default now()
);

create index activity_logs_workspace_created_idx on public.activity_logs (workspace_id, created_at desc);
create index activity_logs_actor_created_idx on public.activity_logs (actor_id, created_at desc);

create or replace function private.log_activity(
  _workspace_id uuid,
  _action text,
  _entity_type text,
  _entity_id uuid,
  _metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_logs (workspace_id, actor_id, action, entity_type, entity_id, metadata)
  values (_workspace_id, (select auth.uid()), _action, _entity_type, _entity_id, coalesce(_metadata, '{}'::jsonb));
$$;

revoke all on function private.log_activity(uuid, text, text, uuid, jsonb) from public;

-- -----------------------------------------------------------------------------
-- New user bootstrap: profile + private personal workspace + preferences.
-- Runs inside the auth.users insert, so it is atomic with account creation.
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _workspace_id uuid;
  _display_name text;
begin
  _display_name := left(
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'LUMA user'
    ),
    80
  );

  insert into public.profiles (id, display_name)
  values (new.id, _display_name);

  insert into public.workspaces (name, kind, owner_id)
  values ('Personal', 'personal', new.id)
  returning id into _workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (_workspace_id, new.id, 'owner');

  insert into public.user_preferences (user_id, last_workspace_id)
  values (new.id, _workspace_id);

  insert into public.activity_logs (workspace_id, actor_id, action, entity_type, entity_id)
  values (_workspace_id, new.id, 'workspace.created', 'workspace', _workspace_id);

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- -----------------------------------------------------------------------------
-- RPC: create a (business) workspace owned by the caller.
-- Personal workspaces are created automatically and cannot be created here.
-- -----------------------------------------------------------------------------
create or replace function public.create_workspace(
  _name text,
  _kind public.workspace_kind default 'business',
  _base_currency text default 'MYR'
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
  if (select count(*) from public.workspaces w where w.owner_id = _uid and w.kind = 'business') >= 10 then
    raise exception 'workspace limit reached' using errcode = 'check_violation';
  end if;

  insert into public.workspaces (name, kind, owner_id, base_currency)
  values (btrim(_name), _kind, _uid, upper(coalesce(_base_currency, 'MYR')))
  returning * into _ws;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (_ws.id, _uid, 'owner');

  perform private.log_activity(_ws.id, 'workspace.created', 'workspace', _ws.id,
                               jsonb_build_object('kind', _kind));
  return _ws;
end;
$$;

revoke all on function public.create_workspace(text, public.workspace_kind, text) from public, anon;
grant execute on function public.create_workspace(text, public.workspace_kind, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Table privileges (defence in depth on top of RLS).
-- anon (signed-out) gets nothing at all on LUMA tables.
-- -----------------------------------------------------------------------------
revoke all on public.profiles, public.workspaces, public.workspace_members,
              public.user_preferences, public.activity_logs from anon;

-- Authenticated users: read through RLS; writes limited to specific columns.
revoke all on public.profiles, public.workspaces, public.workspace_members,
              public.user_preferences, public.activity_logs from authenticated;

grant select on public.profiles, public.workspaces, public.workspace_members,
                public.user_preferences, public.activity_logs to authenticated;

grant update (display_name, avatar_path) on public.profiles to authenticated;
grant update (name, base_currency) on public.workspaces to authenticated;
grant insert (user_id, theme, last_workspace_id, default_currency, locale, notifications)
  on public.user_preferences to authenticated;
grant update (theme, last_workspace_id, default_currency, locale, notifications)
  on public.user_preferences to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.user_preferences  enable row level security;
alter table public.activity_logs     enable row level security;

-- profiles: a user sees and edits only their own profile (for now).
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- workspaces: visible to members; renamable by owner/admin.
create policy workspaces_select_member on public.workspaces
  for select to authenticated
  using (private.is_workspace_member(id));

create policy workspaces_update_admin on public.workspaces
  for update to authenticated
  using (private.has_workspace_role(id, array['owner', 'admin']::public.workspace_role[]))
  with check (private.has_workspace_role(id, array['owner', 'admin']::public.workspace_role[]));

-- workspace_members: members can see who else is in the same workspace.
-- No insert/update/delete policies: membership changes go through RPCs only.
create policy workspace_members_select_member on public.workspace_members
  for select to authenticated
  using (private.is_workspace_member(workspace_id));

-- user_preferences: own row only; remembered workspace must be one you belong to.
create policy user_preferences_select_own on public.user_preferences
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy user_preferences_insert_own on public.user_preferences
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (last_workspace_id is null or private.is_workspace_member(last_workspace_id))
  );

create policy user_preferences_update_own on public.user_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (last_workspace_id is null or private.is_workspace_member(last_workspace_id))
  );

-- activity_logs: read-only for members of the workspace (or own global events).
create policy activity_logs_select_member on public.activity_logs
  for select to authenticated
  using (
    (workspace_id is not null and private.is_workspace_member(workspace_id))
    or (workspace_id is null and actor_id = (select auth.uid()))
  );
