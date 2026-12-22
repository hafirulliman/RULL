-- =============================================================================
-- RULL · Receipts & documents tests (pgTAP)
-- Bucket config, file-row integrity against Storage, links to transactions,
-- storage policies, and isolation between users and roles.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@t.test', '{}'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@t.test', '{}');

create temporary table ctx (k text primary key, v uuid);
grant all on ctx to authenticated;
insert into ctx select 'a_ws', id from workspaces where owner_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
insert into ctx select 'b_ws', id from workspaces where owner_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
insert into ctx values ('doc', gen_random_uuid()), ('f1', gen_random_uuid()), ('f2', gen_random_uuid());
create function pg_temp.c(_k text) returns uuid language sql as $$ select v from ctx where k = _k $$;
create function pg_temp.p(_file text, _ext text default 'jpg') returns text language sql as $$
  select pg_temp.c('a_ws')::text || '/2026/' || pg_temp.c('doc')::text || '/' || pg_temp.c(_file)::text || '.' || _ext
$$;

-- Bucket ---------------------------------------------------------------------
select is((select public from storage.buckets where id = 'receipts'), false, 'receipts bucket is private');
select is((select file_size_limit from storage.buckets where id = 'receipts'), 20971520::bigint, 'receipts bucket limits files to 20 MiB');
select ok((select not ('text/html' = any (allowed_mime_types)) and 'application/pdf' = any (allowed_mime_types)
             from storage.buckets where id = 'receipts'), 'bucket only accepts images and PDFs');

-- Path helpers -----------------------------------------------------------------
select ok(private.receipt_path_valid(pg_temp.p('f1')), 'well-formed path is valid');
select ok(not private.receipt_path_valid(pg_temp.c('a_ws')::text || '/2026/x/../y.jpg'), 'path traversal is invalid');
select ok(not private.receipt_path_valid(pg_temp.p('f1', 'html')), 'unknown extension is invalid');
select is(private.receipt_path_workspace(pg_temp.p('f1')), pg_temp.c('a_ws'), 'workspace is read from the first path segment');
select is(private.receipt_path_workspace('not-a-uuid/2026/a/b.jpg'), null::uuid, 'garbage path has no workspace');

-- Simulate what the Storage API stores after a real upload (as postgres).
insert into storage.objects (bucket_id, name, metadata) values
  ('receipts', pg_temp.p('f1'), '{"mimetype":"image/jpeg","size":12345}'),
  ('receipts', pg_temp.p('f2', 'pdf'), '{"mimetype":"application/pdf","size":777}');

-- =============================================================================
-- As USER A
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select lives_ok($$
  insert into documents (id, workspace_id, title, document_date, total, currency)
  values (pg_temp.c('doc'), pg_temp.c('a_ws'), 'Tesco', '2026-12-01', 54.90, 'MYR')
$$, 'A can create a document');
select throws_ok($$
  insert into documents (workspace_id, title, total) values (pg_temp.c('a_ws'), 'x', 10)
$$, '23514', null, 'a total needs a currency');

select lives_ok($$
  insert into document_files (workspace_id, document_id, storage_path, original_name, mime_type, size_bytes, sha256)
  values (pg_temp.c('a_ws'), pg_temp.c('doc'), pg_temp.p('f1'), 'IMG_1.jpg', 'application/pdf', 1, repeat('a', 64))
$$, 'A can register an uploaded file');
select is((select mime_type || ':' || size_bytes from document_files where storage_path = pg_temp.p('f1')),
          'image/jpeg:12345', 'type and size come from Storage, not the client');
select throws_ok($$
  insert into document_files (workspace_id, document_id, storage_path, original_name, mime_type, size_bytes, sha256)
  values (pg_temp.c('a_ws'), pg_temp.c('doc'), pg_temp.c('a_ws')::text || '/2026/' || pg_temp.c('doc')::text || '/' || gen_random_uuid()::text || '.jpg',
          'x.jpg', 'image/jpeg', 1, repeat('b', 64))
$$, '23514', 'The uploaded file was not found. Please try again.', 'a file row needs a real uploaded object');
select throws_ok($$
  insert into document_files (workspace_id, document_id, storage_path, original_name, mime_type, size_bytes, sha256)
  values (pg_temp.c('a_ws'), pg_temp.c('doc'), pg_temp.c('b_ws')::text || '/2026/' || pg_temp.c('doc')::text || '/' || gen_random_uuid()::text || '.jpg',
          'x.jpg', 'image/jpeg', 1, repeat('b', 64))
$$, '23514', 'invalid storage path', 'a file must live under its own workspace');
select lives_ok($$
  insert into document_files (workspace_id, document_id, storage_path, thumb_path, original_name, mime_type, size_bytes, sha256)
  values (pg_temp.c('a_ws'), pg_temp.c('doc'), pg_temp.p('f2', 'pdf'), pg_temp.p('f2', 'thumb.jpg'), 'inv.pdf', 'application/pdf', 1, repeat('c', 64))
$$, 'a missing optional preview does not block the original');
select is((select thumb_path from document_files where storage_path = pg_temp.p('f2', 'pdf')), null, 'missing preview is cleared');
select throws_ok($$ update document_files set original_name = 'renamed' $$, '42501', null, 'files are immutable (no UPDATE)');

select is((select file_count || ':' || link_count || ':' || total_bytes from document_list where id = pg_temp.c('doc')),
          '2:0:13122', 'list view counts files, links and bytes');

-- Link to a transaction ------------------------------------------------------
insert into accounts (workspace_id, name, type, currency) values (pg_temp.c('a_ws'), 'Bank', 'bank', 'MYR');
insert into ctx select 'bank', id from accounts where name = 'Bank';
insert into transactions (workspace_id, type, account_id, amount, currency, date, description)
values (pg_temp.c('a_ws'), 'expense', pg_temp.c('bank'), 54.90, 'MYR', '2026-12-01', 'Groceries');
insert into ctx select 'tx', id from transactions where description = 'Groceries';
select lives_ok($$
  insert into transaction_documents (transaction_id, document_id, workspace_id)
  values (pg_temp.c('tx'), pg_temp.c('doc'), pg_temp.c('a_ws'))
$$, 'A can attach the document to a transaction');
select is((select link_count from document_list where id = pg_temp.c('doc')), 1, 'link is counted');

-- Storage delete policy: referenced objects stay.
select is((select count(*)::int from storage.objects where name = pg_temp.p('f1')), 1, 'A can see own object');

-- Deleting the transaction keeps the receipt (evidence is never lost implicitly).
delete from transactions where id = pg_temp.c('tx');
select is((select count(*)::int from documents where id = pg_temp.c('doc')), 1, 'deleting a transaction keeps its receipt');
select is((select link_count from document_list where id = pg_temp.c('doc')), 0, 'and removes only the link');

-- =============================================================================
-- As USER B
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from documents), 0, 'B sees no documents of A');
select is((select count(*)::int from document_files), 0, 'B sees no files of A');
select is((select count(*)::int from storage.objects where bucket_id = 'receipts'), 0, 'B sees no stored objects of A');
select throws_ok($$
  insert into documents (workspace_id, title) values (pg_temp.c('a_ws'), 'x')
$$, '42501', null, 'B cannot create documents in A''s workspace');
select throws_ok($$
  insert into storage.objects (bucket_id, name, metadata)
  values ('receipts', pg_temp.c('a_ws')::text || '/2026/' || gen_random_uuid() || '/' || gen_random_uuid() || '.jpg', '{}')
$$, '42501', null, 'B cannot upload into A''s workspace folder');
select is_empty($$ update documents set title = 'pwned' returning id $$, 'B cannot edit A''s documents');

-- Viewer on a business workspace: can read, cannot add.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);
insert into ctx select 'biz2', (public.create_workspace('A Biz')).id;
reset role;
insert into workspace_members (workspace_id, user_id, role) values (pg_temp.c('biz2'), 'bbbbbbbb-0000-0000-0000-00000000000b', 'viewer');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select throws_ok($$
  insert into documents (workspace_id, title) values (pg_temp.c('biz2'), 'x')
$$, '42501', null, 'a viewer cannot add documents');
select throws_ok($$
  insert into storage.objects (bucket_id, name, metadata)
  values ('receipts', pg_temp.c('biz2')::text || '/2026/' || gen_random_uuid() || '/' || gen_random_uuid() || '.jpg', '{}')
$$, '42501', null, 'a viewer cannot upload files');

-- Whole-workspace deletion still works with documents present.
reset role;
select lives_ok($$ delete from documents where id = pg_temp.c('doc') $$, 'a document with files can be deleted');

select * from finish();
rollback;
