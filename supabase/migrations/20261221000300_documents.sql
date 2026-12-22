-- =============================================================================
-- RULL Phase 3: receipts and documents
--
-- * Private Storage bucket "receipts". Object path:
--     {workspace_id}/{yyyy}/{document_id}/{file_id}.{ext}
--     {workspace_id}/{yyyy}/{document_id}/{file_id}.thumb.jpg   (preview only)
--   Storage policies check workspace membership from the first path segment,
--   so files are protected by the same rules as the database rows.
-- * Originals are immutable: there is no UPDATE policy on storage objects and
--   no UPDATE grant on document_files. The original is always kept as
--   evidence; previews are separate, smaller copies.
-- * A file row can only be created for an object that really exists in the
--   bucket under that workspace and document; its MIME type and size are read
--   from Storage's own record of the upload, not trusted from the client.
-- * Deleting a document removes its rows; the app then removes the objects.
--   Storage only lets an editor delete objects no row refers to any more.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Bucket (private, size- and type-limited). Created here so hosted projects
-- get it from `supabase db push`, exactly like the tables.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts', 'receipts', false, 20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- Path helpers
-- -----------------------------------------------------------------------------
create or replace function private.receipt_path_workspace(_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when _name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
      then split_part(_name, '/', 1)::uuid
  end;
$$;

-- {ws}/{yyyy}/{doc}/{file}.{ext} or {file}.thumb.jpg
create or replace function private.receipt_path_valid(_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select _name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(19|20)[0-9]{2}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.(jpg|png|webp|heic|heif|pdf)|\.thumb\.jpg)$';
$$;

-- -----------------------------------------------------------------------------
-- documents
-- -----------------------------------------------------------------------------
create type public.document_type as enum ('receipt', 'invoice', 'bill', 'statement', 'tax', 'other');

create table public.documents (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  doc_type      public.document_type not null default 'receipt',
  -- Merchant or a short title, e.g. "Tesco" or "EA form 2026".
  title         text check (title is null or char_length(btrim(title)) between 1 and 120),
  document_date date not null default current_date check (document_date between date '1900-01-01' and date '2200-12-31'),
  total         numeric(19, 4) check (total is null or total >= 0),
  currency      char(3) check (currency is null or currency ~ '^[A-Z]{3}$'),
  notes         text check (notes is null or char_length(notes) <= 2000),
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, workspace_id),
  constraint documents_total_needs_currency check (total is null or currency is not null)
);

create index documents_workspace_date_idx on public.documents (workspace_id, document_date desc);

create trigger documents_set_updated_at before update on public.documents
  for each row execute function private.set_updated_at();
create trigger documents_prevent_workspace_change before update on public.documents
  for each row execute function private.prevent_workspace_change();
create trigger documents_stamp_created_by before insert on public.documents
  for each row execute function private.stamp_created_by();

-- -----------------------------------------------------------------------------
-- document_files: one row per uploaded original (photos of each page, a PDF)
-- -----------------------------------------------------------------------------
create table public.document_files (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  document_id   uuid not null,
  storage_path  text not null unique,
  thumb_path    text unique,
  original_name text not null check (char_length(original_name) between 1 and 255),
  mime_type     text not null,
  size_bytes    bigint not null check (size_bytes > 0),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  width         integer check (width is null or width > 0),
  height        integer check (height is null or height > 0),
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  foreign key (document_id, workspace_id) references public.documents (id, workspace_id) on delete cascade
);

create index document_files_document_idx on public.document_files (document_id, created_at);
create index document_files_hash_idx on public.document_files (workspace_id, sha256);

create trigger document_files_stamp_created_by before insert on public.document_files
  for each row execute function private.stamp_created_by();

-- Verify the objects exist where they should and take type/size from Storage.
create or replace function private.validate_document_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _doc   public.documents;
  _obj   record;
  _thumb record;
  _prefix text;
begin
  select * into _doc from public.documents d
   where d.id = new.document_id and d.workspace_id = new.workspace_id;
  if not found then
    raise exception 'document not found' using errcode = '23503';
  end if;

  if (select count(*) from public.document_files f where f.document_id = new.document_id) >= 20 then
    raise exception 'A document can have at most 20 files.' using errcode = '23514';
  end if;

  _prefix := new.workspace_id::text || '/';
  if not private.receipt_path_valid(new.storage_path)
     or left(new.storage_path, length(_prefix)) <> _prefix
     or split_part(new.storage_path, '/', 3) <> new.document_id::text
     or new.storage_path like '%.thumb.jpg' then
    raise exception 'invalid storage path' using errcode = '23514';
  end if;

  select o.metadata into _obj from storage.objects o
   where o.bucket_id = 'receipts' and o.name = new.storage_path;
  if not found then
    raise exception 'The uploaded file was not found. Please try again.' using errcode = '23514';
  end if;

  new.mime_type  := coalesce(_obj.metadata ->> 'mimetype', new.mime_type);
  new.size_bytes := coalesce((_obj.metadata ->> 'size')::bigint, new.size_bytes);
  if new.mime_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf') then
    raise exception 'That file type is not supported.' using errcode = '23514';
  end if;

  if new.thumb_path is not null then
    if not private.receipt_path_valid(new.thumb_path)
       or new.thumb_path <> regexp_replace(new.storage_path, '\.[a-z]+$', '') || '.thumb.jpg' then
      raise exception 'invalid preview path' using errcode = '23514';
    end if;
    select o.name into _thumb from storage.objects o
     where o.bucket_id = 'receipts' and o.name = new.thumb_path;
    if not found then
      new.thumb_path := null; -- preview is optional; never fail the original over it
    end if;
  end if;
  return new;
end;
$$;

create trigger document_files_validate before insert on public.document_files
  for each row execute function private.validate_document_file();

-- -----------------------------------------------------------------------------
-- transaction_documents: many receipts per transaction, and vice versa
-- -----------------------------------------------------------------------------
create table public.transaction_documents (
  transaction_id uuid not null,
  document_id    uuid not null,
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  primary key (transaction_id, document_id),
  foreign key (transaction_id, workspace_id) references public.transactions (id, workspace_id) on delete cascade,
  foreign key (document_id, workspace_id) references public.documents (id, workspace_id) on delete cascade
);

create index transaction_documents_document_idx on public.transaction_documents (document_id);
create index transaction_documents_workspace_idx on public.transaction_documents (workspace_id);

create trigger transaction_documents_stamp_created_by before insert on public.transaction_documents
  for each row execute function private.stamp_created_by();

-- -----------------------------------------------------------------------------
-- Audit (no amounts, no file names)
-- -----------------------------------------------------------------------------
create trigger documents_audit after insert or update or delete on public.documents
  for each row execute function private.audit_row();
create trigger document_files_audit after insert or delete on public.document_files
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- List view: one row per document with counts and a cover file
-- -----------------------------------------------------------------------------
create view public.document_list
with (security_invoker = true) as
select
  d.*,
  coalesce(f.file_count, 0)  as file_count,
  coalesce(f.total_bytes, 0) as total_bytes,
  coalesce(l.link_count, 0)  as link_count,
  c.storage_path as cover_path,
  c.thumb_path   as cover_thumb_path,
  c.mime_type    as cover_mime
from public.documents d
left join lateral (
  select count(*)::int as file_count, sum(x.size_bytes)::bigint as total_bytes
  from public.document_files x where x.document_id = d.id
) f on true
left join lateral (
  select count(*)::int as link_count
  from public.transaction_documents t where t.document_id = d.id
) l on true
left join lateral (
  select x.storage_path, x.thumb_path, x.mime_type
  from public.document_files x where x.document_id = d.id
  order by x.created_at, x.id limit 1
) c on true;

-- -----------------------------------------------------------------------------
-- RLS + grants
-- -----------------------------------------------------------------------------
alter table public.documents enable row level security;
alter table public.document_files enable row level security;
alter table public.transaction_documents enable row level security;

revoke all on public.documents, public.document_files, public.transaction_documents, public.document_list from anon, authenticated;

grant select, insert, delete on public.documents to authenticated;
grant update (doc_type, title, document_date, total, currency, notes) on public.documents to authenticated;
-- Files are immutable once uploaded: no UPDATE.
grant select, insert, delete on public.document_files to authenticated;
grant select, insert, delete on public.transaction_documents to authenticated;
grant select on public.document_list to authenticated;

do $$
declare t text;
begin
  foreach t in array array['documents', 'document_files', 'transaction_documents'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.is_workspace_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.can_edit_workspace(workspace_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.can_edit_workspace(workspace_id))', t || '_delete', t);
  end loop;
end $$;

create policy documents_update on public.documents for update to authenticated
  using (private.can_edit_workspace(workspace_id))
  with check (private.can_edit_workspace(workspace_id));

-- -----------------------------------------------------------------------------
-- Storage policies for the private bucket
-- -----------------------------------------------------------------------------
create policy "receipts: members read" on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and private.is_workspace_member(private.receipt_path_workspace(name))
  );

create policy "receipts: editors upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and private.receipt_path_valid(name)
    and private.can_edit_workspace(private.receipt_path_workspace(name))
  );

-- Only objects no document refers to any more (after the document or file row
-- was deleted, or an upload that never got a row).
create policy "receipts: editors remove unreferenced" on storage.objects for delete to authenticated
  using (
    bucket_id = 'receipts'
    and private.can_edit_workspace(private.receipt_path_workspace(name))
    and not exists (
      select 1 from public.document_files f
      where f.storage_path = storage.objects.name or f.thumb_path = storage.objects.name
    )
  );
-- No UPDATE policy: an uploaded original can never be overwritten.
