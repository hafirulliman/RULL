-- RULL Phase 6: faster Row Level Security, same rules.
--
-- Before: each workspace table's policy called private.is_workspace_member(workspace_id)
-- (or can_edit_workspace) for EVERY row. Those are SECURITY DEFINER functions, which
-- Postgres can't inline, so a query over 50,000 transactions ran 50,000 membership
-- lookups (counting them took ~280 ms; the account-balance view ~1.4 s).
--
-- After: the policy compares workspace_id with the list of the user's workspaces,
-- which Postgres computes ONCE per query (Supabase's documented RLS performance
-- pattern). Who can see or change what is unchanged; the pgTAP and API isolation
-- suites verify it. Storage policies are unchanged (they check one file at a time).

create function private.member_workspace_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.workspace_id
  from public.workspace_members m
  where m.user_id = (select auth.uid());
$$;

create function private.editable_workspace_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.workspace_id
  from public.workspace_members m
  where m.user_id = (select auth.uid())
    and m.role in ('owner', 'admin', 'editor');
$$;

revoke all on function private.member_workspace_ids() from public;
revoke all on function private.editable_workspace_ids() from public;
grant execute on function private.member_workspace_ids() to authenticated;
grant execute on function private.editable_workspace_ids() to authenticated;

alter policy accounts_delete on public.accounts
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy accounts_insert on public.accounts
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy accounts_select on public.accounts
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy accounts_update on public.accounts
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy activity_logs_select_member on public.activity_logs
  using ((((workspace_id IS NOT NULL) AND (workspace_id in (select private.member_workspace_ids()))) OR ((workspace_id IS NULL) AND (actor_id = ( SELECT auth.uid() AS uid)))));

alter policy budgets_delete on public.budgets
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy budgets_insert on public.budgets
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy budgets_select on public.budgets
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy budgets_update on public.budgets
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy categories_delete on public.categories
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy categories_insert on public.categories
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy categories_select on public.categories
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy categories_update on public.categories
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy document_files_delete on public.document_files
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy document_files_insert on public.document_files
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy document_files_select on public.document_files
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy documents_delete on public.documents
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy documents_insert on public.documents
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy documents_select on public.documents
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy documents_update on public.documents
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy exchange_rates_delete on public.exchange_rates
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy exchange_rates_insert on public.exchange_rates
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy exchange_rates_select on public.exchange_rates
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy exchange_rates_update on public.exchange_rates
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy recurring_transactions_delete on public.recurring_transactions
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy recurring_transactions_insert on public.recurring_transactions
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy recurring_transactions_select on public.recurring_transactions
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy recurring_transactions_update on public.recurring_transactions
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy tags_delete on public.tags
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy tags_insert on public.tags
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy tags_select on public.tags
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy tags_update on public.tags
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy tax_claim_documents_insert on public.tax_claim_documents
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND (workspace_id in (select private.member_workspace_ids()))));

alter policy tax_claim_documents_select on public.tax_claim_documents
  using (((user_id = ( SELECT auth.uid() AS uid)) AND (workspace_id in (select private.member_workspace_ids()))));

alter policy transaction_documents_delete on public.transaction_documents
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy transaction_documents_insert on public.transaction_documents
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy transaction_documents_select on public.transaction_documents
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy transaction_tags_delete on public.transaction_tags
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy transaction_tags_insert on public.transaction_tags
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy transaction_tags_select on public.transaction_tags
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy transaction_tags_update on public.transaction_tags
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy transactions_delete on public.transactions
  using ((workspace_id in (select private.editable_workspace_ids())));

alter policy transactions_insert on public.transactions
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy transactions_select on public.transactions
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy transactions_update on public.transactions
  using ((workspace_id in (select private.editable_workspace_ids())))
  with check ((workspace_id in (select private.editable_workspace_ids())));

alter policy user_preferences_insert_own on public.user_preferences
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND ((last_workspace_id IS NULL) OR (last_workspace_id in (select private.member_workspace_ids())))));

alter policy user_preferences_update_own on public.user_preferences
  using ((user_id = ( SELECT auth.uid() AS uid)))
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND ((last_workspace_id IS NULL) OR (last_workspace_id in (select private.member_workspace_ids())))));

alter policy workspace_members_select_member on public.workspace_members
  using ((workspace_id in (select private.member_workspace_ids())));

alter policy workspaces_select_member on public.workspaces
  using ((id in (select private.member_workspace_ids())));
