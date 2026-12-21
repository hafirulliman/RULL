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
const check = (name, ok) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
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
