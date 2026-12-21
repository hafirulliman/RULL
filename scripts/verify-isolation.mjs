#!/usr/bin/env node
/**
 * End-to-end data-isolation check through the real Supabase API.
 *
 * Creates two throwaway users on the LOCAL Supabase stack, then tries to reach
 * one user's data with the other user's real session — exactly what a
 * malicious client with a valid login could attempt. Cleans up afterwards.
 *
 * Usage (local stack running):  npm run verify:isolation
 *
 * Refuses to run against anything but localhost, because it needs the secret
 * key and creates users.
 */
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const status = Object.fromEntries(
  execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\n")
    .map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = status;
if (!API_URL || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(API_URL)) {
  console.error("Refusing to run: local Supabase stack not detected.");
  process.exit(2);
}

const admin = createClient(API_URL, SECRET_KEY, { auth: { persistSession: false } });
const client = () => createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false } });
const password = `Iso${Math.random().toString(36).slice(2)}A1x`;
const stamp = Date.now();

let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
};

const created = [];
async function makeUser(label) {
  const { data, error } = await admin.auth.admin.createUser({
    email: `${label}-${stamp}@isolation.test`,
    password,
    email_confirm: true,
    user_metadata: { display_name: label },
  });
  if (error) throw error;
  created.push(data.user.id);
  const c = client();
  const s = await c.auth.signInWithPassword({ email: data.user.email, password });
  if (s.error) throw s.error;
  return { c, id: data.user.id };
}

try {
  const A = await makeUser("owner");
  const B = await makeUser("second");

  const biz = await A.c.rpc("create_workspace", { _name: "Isolation Biz", _kind: "business", _base_currency: "MYR" });
  check("owner can create a business workspace", !biz.error && biz.data?.kind === "business");
  const aWs = (await A.c.from("workspaces").select("id,kind,name")).data ?? [];
  check("owner sees personal + business", aWs.length === 2);
  const aPersonal = aWs.find((w) => w.kind === "personal");

  const bWs = (await B.c.from("workspaces").select("id")).data ?? [];
  check("second user sees only their own workspace", bWs.length === 1);
  const byId = await B.c.from("workspaces").select("id").in("id", aWs.map((w) => w.id));
  check("second user cannot read owner's workspaces by ID", byId.data?.length === 0);
  const members = await B.c.from("workspace_members").select("*").eq("workspace_id", biz.data.id);
  check("second user cannot list owner's business members", members.data?.length === 0);
  const join = await B.c.from("workspace_members").insert({ workspace_id: biz.data.id, user_id: B.id, role: "editor" });
  check("second user cannot add themselves to owner's business", !!join.error);
  const upd = await B.c.from("workspaces").update({ name: "pwned" }).eq("id", aPersonal.id).select();
  check("second user's update of owner's workspace changes 0 rows", (upd.data?.length ?? 0) === 0);
  const prof = await B.c.from("profiles").select("*").eq("id", A.id);
  check("second user cannot read owner's profile", prof.data?.length === 0);
  const pref = await B.c.from("user_preferences").update({ last_workspace_id: aPersonal.id }).eq("user_id", B.id).select();
  check("second user cannot reference owner's workspace in preferences", !!pref.error);
  const priv = await B.c.schema("private").rpc("is_workspace_member", { _workspace_id: aPersonal.id });
  check("private helper schema is not exposed", !!priv.error);
  const anon = await client().from("workspaces").select("id");
  check("signed-out requests get nothing", !!anon.error || anon.data?.length === 0);
  // ---- Finance data (Phase 2) ----
  const acc = await A.c.from("accounts").insert({ workspace_id: aPersonal.id, name: "Iso Bank", type: "bank", currency: "MYR", opening_balance: "1000" }).select().single();
  check("owner can create an account", !acc.error);
  const cats = (await A.c.from("categories").select("id,kind").eq("workspace_id", aPersonal.id)).data ?? [];
  const food = cats.find((c) => c.kind === "expense");
  const tx = await A.c
    .from("transactions")
    .insert({ workspace_id: aPersonal.id, type: "expense", account_id: acc.data.id, category_id: food.id, amount: "12.34", currency: "XXX", date: "2026-12-01", description: "secret lunch" })
    .select()
    .single();
  check("owner can record a transaction", !tx.error);

  const tables = ["accounts", "categories", "transactions", "tags", "recurring_transactions", "budgets", "account_balances"];
  for (const t of tables) {
    const r = await B.c.from(t).select("*").eq("workspace_id", aPersonal.id);
    check(`second user reads 0 rows of owner's ${t}`, !r.error && r.data.length === 0);
  }
  const txById = await B.c.from("transactions").select("*").eq("id", tx.data.id);
  check("second user cannot fetch owner's transaction by its ID", txById.data?.length === 0);
  const txUpd = await B.c.from("transactions").update({ amount: "1" }).eq("id", tx.data.id).select();
  check("second user's edit of owner's transaction changes 0 rows", (txUpd.data?.length ?? 0) === 0);
  const txDel = await B.c.from("transactions").delete().eq("id", tx.data.id).select();
  check("second user's delete of owner's transaction removes 0 rows", (txDel.data?.length ?? 0) === 0);
  const inject = await B.c.from("transactions").insert({ workspace_id: aPersonal.id, type: "income", account_id: acc.data.id, amount: "1", currency: "XXX", date: "2026-12-01", description: "x" });
  check("second user cannot insert into owner's workspace", !!inject.error);
  const bPersonal = bWs[0].id;
  const steal = await B.c.from("transactions").insert({ workspace_id: bPersonal, type: "expense", account_id: acc.data.id, amount: "1", currency: "XXX", date: "2026-12-01", description: "x" });
  check("second user cannot attach owner's account to their own transaction", !!steal.error);
  const sum = await B.c.rpc("period_summary", { _workspace_id: aPersonal.id, _from: "2026-01-01", _to: "2026-12-31" });
  check("second user's summary of owner's workspace is empty", !sum.error && (sum.data?.length ?? 0) === 0);
  const tags = await B.c.rpc("set_transaction_tags", { _transaction_id: tx.data.id, _names: ["x"] });
  check("second user cannot tag owner's transaction", !!tags.error);
  const txAfter = await A.c.from("transactions").select("amount").eq("id", tx.data.id).single();
  check("owner's transaction unchanged", Number(txAfter.data?.amount) === 12.34);

  // ---- Receipts & files (Phase 3) ----
  const doc = await A.c.from("documents").insert({ workspace_id: aPersonal.id, title: "Secret receipt" }).select().single();
  check("owner can create a document", !doc.error);
  const path = `${aPersonal.id}/2026/${doc.data.id}/${crypto.randomUUID()}.png`;
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c20000000049454e44ae426082", "hex");
  const up = await A.c.storage.from("receipts").upload(path, png, { contentType: "image/png" });
  check("owner can upload into own workspace folder", !up.error);
  const fileRow = await A.c.from("document_files").insert({ workspace_id: aPersonal.id, document_id: doc.data.id, storage_path: path, original_name: "r.png", mime_type: "image/png", size_bytes: png.length, sha256: "0".repeat(64) });
  check("owner can register the file", !fileRow.error);

  for (const t of ["documents", "document_files", "transaction_documents", "document_list"]) {
    const r = await B.c.from(t).select("*").eq("workspace_id", aPersonal.id);
    check(`second user reads 0 rows of owner's ${t}`, !r.error && r.data.length === 0);
  }
  const sign = await B.c.storage.from("receipts").createSignedUrl(path, 60);
  check("second user cannot create a signed link to owner's file", !!sign.error);
  const dl = await B.c.storage.from("receipts").download(path);
  check("second user cannot download owner's file", !!dl.error);
  const list = await B.c.storage.from("receipts").list(`${aPersonal.id}/2026/${doc.data.id}`);
  check("second user cannot list owner's folder", (list.data ?? []).length === 0);
  const bUp = await B.c.storage.from("receipts").upload(`${aPersonal.id}/2026/${doc.data.id}/${crypto.randomUUID()}.png`, png, { contentType: "image/png" });
  check("second user cannot upload into owner's folder", !!bUp.error);
  const bRm = await B.c.storage.from("receipts").remove([path]);
  check("second user cannot delete owner's file", (bRm.data ?? []).length === 0);
  const bLink = await B.c.from("transaction_documents").insert({ workspace_id: bPersonal, transaction_id: tx.data.id, document_id: doc.data.id });
  check("second user cannot link owner's receipt", !!bLink.error);
  const anonSign = await client().storage.from("receipts").createSignedUrl(path, 60);
  check("signed-out requests cannot reach files", !!anonSign.error);
  const pub = await fetch(`${API_URL}/storage/v1/object/public/receipts/${path}`);
  check("bucket is not public", pub.status >= 400);
  const over = await A.c.storage.from("receipts").upload(path, png, { contentType: "image/png", upsert: true });
  check("even the owner cannot overwrite an original", !!over.error);
  const sameRm = await A.c.storage.from("receipts").remove([path]);
  check("a file still in use cannot be deleted from storage", (sameRm.data ?? []).length === 0);
  const own = await A.c.storage.from("receipts").createSignedUrl(path, 60);
  check("owner can open own file via signed link", !own.error && (await fetch(own.data.signedUrl)).status === 200);
  // Clean up the stored object (the workspace delete below removes the rows).
  await A.c.from("documents").delete().eq("id", doc.data.id);
  await A.c.storage.from("receipts").remove([path]);

  // --- Phase 4: reports and exchange rates
  const rate = await A.c.from("exchange_rates").insert({ workspace_id: aPersonal.id, currency: "KRW", rate: "0.0032", effective_date: "2026-12-01" }).select().single();
  check("owner can save an exchange rate", !rate.error && String(rate.data?.rate) === "0.0032");
  const rRead = await B.c.from("exchange_rates").select("*").eq("workspace_id", aPersonal.id);
  check("second user reads 0 of owner's exchange rates", !rRead.error && rRead.data.length === 0);
  const rUpd = await B.c.from("exchange_rates").update({ rate: "9" }).eq("id", rate.data.id).select();
  check("second user's edit of owner's rate changes 0 rows", (rUpd.data?.length ?? 0) === 0);
  const rIns = await B.c.from("exchange_rates").insert({ workspace_id: aPersonal.id, currency: "USD", rate: "4", effective_date: "2026-12-01" });
  check("second user cannot add a rate to owner's workspace", !!rIns.error);
  for (const fn of ["report_lines", "report_account_activity", "monthly_totals"]) {
    const r = await B.c.rpc(fn, { _workspace_id: aPersonal.id, _from: "2026-01-01", _to: "2026-12-31" });
    check(`second user's ${fn} of owner's workspace is empty`, !r.error && (r.data?.length ?? 0) === 0);
  }
  const own4 = await A.c.rpc("report_lines", { _workspace_id: aPersonal.id, _from: "2026-01-01", _to: "2026-12-31" });
  check("owner's own report has their data", !own4.error && own4.data.length > 0);
  const logB = await B.c.rpc("log_export", { _workspace_id: aPersonal.id, _report: "transactions", _format: "csv", _from: "2026-01-01", _to: "2026-12-31" });
  check("second user cannot log exports in owner's workspace", !!logB.error);
  const logBad = await A.c.rpc("log_export", { _workspace_id: aPersonal.id, _report: "<script>", _format: "csv", _from: "2026-01-01", _to: "2026-12-31" });
  check("export log accepts only known report types", !!logBad.error);
  const anonRep = await client().rpc("report_lines", { _workspace_id: aPersonal.id, _from: "2026-01-01", _to: "2026-12-31" });
  check("signed-out requests cannot run reports", !!anonRep.error || (anonRep.data?.length ?? 0) === 0);

  // --- Phase 5: tax records are private to each person (not shared by workspace)
  const rules = await B.c.from("tax_rule_sets").select("id, year_of_assessment").eq("status", "verified");
  check("any signed-in user can read verified tax rules", !rules.error && rules.data.length > 0);
  const ruleEdit = await A.c.from("tax_rule_sets").update({ notes: "changed" }).eq("id", rules.data[0].id).select();
  check("nobody can edit tax rules from the app", !!ruleEdit.error || (ruleEdit.data?.length ?? 0) === 0);
  const ty = await A.c.from("tax_years").insert({ year_of_assessment: 2025 }).select().single();
  check("owner can start a tax year", !ty.error && ty.data.user_id === A.id);
  const inc = await A.c.from("tax_income_items").insert({ tax_year_id: ty.data.id, kind: "employment", description: "Salary", amount: "96000" }).select().single();
  check("owner can record tax income", !inc.error);
  const cl = await A.c.from("tax_relief_claims").insert({ tax_year_id: ty.data.id, relief_code: "epf", amount: "4000", confirmed: true }).select().single();
  check("owner can record a relief claim", !cl.error);
  const pay = await A.c.from("tax_payments").insert({ tax_year_id: ty.data.id, kind: "pcb", amount: "4200" }).select().single();
  check("owner can record PCB", !pay.error);
  const taxDoc = await A.c.from("documents").insert({ workspace_id: aPersonal.id, title: "EPF statement" }).select().single();
  const link = await A.c.from("tax_claim_documents").insert({ claim_id: cl.data.id, document_id: taxDoc.data.id, workspace_id: aPersonal.id });
  check("owner can attach own receipt as evidence", !link.error, link.error?.message);
  for (const t of ["tax_years", "tax_income_items", "tax_relief_claims", "tax_payments", "tax_claim_documents"]) {
    const r = await B.c.from(t).select("*");
    check(`second user reads 0 rows of owner's ${t}`, !r.error && r.data.length === 0);
  }
  const tyUpd = await B.c.from("tax_years").update({ notes: "x" }).eq("id", ty.data.id).select();
  check("second user's edit of owner's tax year changes 0 rows", (tyUpd.data?.length ?? 0) === 0);
  const incDel = await B.c.from("tax_income_items").delete().eq("id", inc.data.id).select();
  check("second user's delete of owner's tax income removes 0 rows", (incDel.data?.length ?? 0) === 0);
  const incIns = await B.c.from("tax_income_items").insert({ tax_year_id: ty.data.id, kind: "other", description: "x", amount: "1" });
  check("second user cannot add income to owner's tax year", !!incIns.error);
  const tyFor = await B.c.from("tax_years").insert({ year_of_assessment: 2024, user_id: A.id });
  check("second user cannot create a tax year for the owner", !!tyFor.error);
  const bTy = await B.c.from("tax_years").insert({ year_of_assessment: 2025 }).select().single();
  const bInc = await B.c.from("tax_income_items").insert({ tax_year_id: bTy.data.id, kind: "business", description: "x", amount: "1", source_workspace_id: aPersonal.id });
  check("second user cannot use owner's workspace as an income source", !!bInc.error);
  const bCl = await B.c.from("tax_relief_claims").insert({ tax_year_id: bTy.data.id, relief_code: "epf", amount: "1" }).select().single();
  const bLinkTax = await B.c.from("tax_claim_documents").insert({ claim_id: bCl.data.id, document_id: taxDoc.data.id, workspace_id: aPersonal.id });
  check("second user cannot attach owner's receipt to their own claim", !!bLinkTax.error);
  const anonTax = await client().from("tax_years").select("*");
  check("signed-out requests cannot read tax years", !!anonTax.error || anonTax.data.length === 0);
  const incAfter = await A.c.from("tax_income_items").select("amount").eq("id", inc.data.id).single();
  check("owner's tax income unchanged", Number(incAfter.data?.amount) === 96000);

  const after = await A.c.from("workspaces").select("name").eq("id", aPersonal.id).single();
  check("owner's data unchanged", after.data?.name === aPersonal.name);
} catch (e) {
  console.error("ERROR", e?.message ?? e);
  failures++;
} finally {
  // Remove the throwaway users and their workspaces.
  for (const id of created) {
    await admin.from("workspaces").delete().eq("owner_id", id);
    await admin.auth.admin.deleteUser(id);
  }
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll isolation checks passed.");
process.exit(failures ? 1 : 0);
