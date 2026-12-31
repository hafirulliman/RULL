-- Categories: save a new display order in one request (drag & drop on the
-- Categories page). Adds one function; no table, column or row is changed by
-- running this file.
--
-- SECURITY INVOKER: the update runs as the signed-in user, so the existing RLS
-- policies decide what may change (only editors of that workspace). Ids that
-- are not in the given workspace, or that the user cannot edit, are ignored.

create or replace function public.reorder_categories(_workspace_id uuid, _ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.categories c
     set sort_order = o.ord::integer
    from unnest(_ids) with ordinality as o(id, ord)
   where c.id = o.id
     and c.workspace_id = _workspace_id
     and c.sort_order is distinct from o.ord::integer;
$$;

revoke all on function public.reorder_categories(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_categories(uuid, uuid[]) to authenticated;
