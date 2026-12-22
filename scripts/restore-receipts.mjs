#!/usr/bin/env node
/**
 * Put receipt/document files from a backup folder (made by backup-receipts)
 * back into Supabase Storage. Run it AFTER the database has been restored, so
 * the file list in the database matches the backup. See docs/SETUP.md,
 * "Restore".
 *
 *   SUPABASE_URL=https://<ref>.supabase.co \
 *   SUPABASE_SECRET_KEY=<secret key from Project Settings → API keys> \
 *   npm run restore:receipts -- ./rull-receipts-backup
 *
 * * Only uploads files the restored database lists in document_files.
 * * Checks every file against the SHA-256 recorded at upload before sending it.
 * * Never overwrites or deletes: a file already in Storage is left alone.
 * * Safe to re-run.
 *
 * The secret key bypasses all access rules. Use it only on your own computer
 * and never commit it.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
const dir = process.argv[2] && path.resolve(process.argv[2]);
if (!url || !key || !dir) {
  console.error("Usage: SUPABASE_URL=… SUPABASE_SECRET_KEY=… npm run restore:receipts -- <backup folder>");
  process.exit(2);
}
if (!existsSync(path.join(dir, "manifest.json"))) {
  console.error(`No manifest.json in ${dir}. Point this at a folder made by backup:receipts.`);
  process.exit(2);
}

const sb = createClient(url, key, { auth: { persistSession: false } });
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const PATH_RE = /^[0-9a-f-]{36}\/\d{4}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z]+$/;

// What the restored database expects.
const expected = new Map();
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb.from("document_files").select("storage_path, mime_type, sha256").order("created_at").range(from, from + 999);
  if (error) {
    console.error("Could not read the file list:", error.message);
    process.exit(1);
  }
  for (const f of data) expected.set(f.storage_path, f);
  if (data.length < 1000) break;
}

const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
let uploaded = 0;
let present = 0;
const problems = [];
for (const m of manifest.files ?? []) {
  const f = expected.get(m.storage_path);
  if (!PATH_RE.test(m.storage_path)) {
    problems.push(`${m.storage_path}: unexpected path, skipped`);
    continue;
  }
  if (!f) {
    problems.push(`${m.storage_path}: not in the restored database, skipped`);
    continue;
  }
  const file = path.join(dir, m.storage_path);
  if (!existsSync(file)) {
    problems.push(`${m.storage_path}: missing from the backup folder`);
    continue;
  }
  const buf = await readFile(file);
  if (sha256(buf) !== f.sha256) {
    problems.push(`${m.storage_path}: backup copy does not match the recorded hash, not uploaded`);
    continue;
  }
  const { error } = await sb.storage.from("receipts").upload(m.storage_path, buf, { contentType: f.mime_type, upsert: false });
  if (!error) uploaded++;
  else if (/exists|duplicate/i.test(error.message)) present++;
  else problems.push(`${m.storage_path}: ${error.message}`);
}

const inBackup = new Set((manifest.files ?? []).map((m) => m.storage_path));
const notInBackup = [...expected.keys()].filter((p) => !inBackup.has(p));

console.log(`Files in database: ${expected.size} · uploaded: ${uploaded} · already in Storage: ${present}`);
if (notInBackup.length) problems.push(`${notInBackup.length} file(s) listed in the database are not in this backup (newer than the backup?)`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("All files restored and verified.");
