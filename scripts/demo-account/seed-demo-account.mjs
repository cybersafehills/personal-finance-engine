#!/usr/bin/env node
// Creates the App Review demo account with invented sample data, or removes it.
//
//   node scripts/demo-account/seed-demo-account.mjs --dry-run
//   node scripts/demo-account/seed-demo-account.mjs
//   node scripts/demo-account/seed-demo-account.mjs --teardown
//
// Settings come from the environment, never the command line, so they stay out of
// shell history and process lists:
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY   (required)
//   DEMO_EMAIL      default contact+appreview@cybersafehills.com
//   DEMO_PASSWORD   default: generated, written to --password-file, never printed
//
// Running against production (the project in PRODUCTION_REF) needs BOTH
//   --allow-production   and   --confirm <the demo email>
// so it cannot happen by accident. Two-step verification is left off on purpose:
// the App Review team cannot receive a code. The data is invented. It is added
// through the same database functions the app uses, signed in as the demo user.

import { createRequire } from "node:module";
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "..", "..", "web", "package.json"));
const { createClient } = require("@supabase/supabase-js");

const PRODUCTION_REF = "zttxsaiywkfrbdxgzbjd";
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = (process.env.DEMO_EMAIL || "contact+appreview@cybersafehills.com").trim().toLowerCase();
if (!url || !anonKey || !serviceKey) fail("set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY");

const host = new URL(url).hostname;
const isProduction = host.includes(PRODUCTION_REF);
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(host);
if (isProduction || !isLocal) {
  if (!flag("--allow-production") || option("--confirm") !== email) {
    fail(`this is not a local database (${host}). Add --allow-production --confirm ${email} to continue.`);
  }
}

const quiet = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(url, serviceKey, quiet);

async function findUser() {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`could not look up the account: ${error.message}`);
    const found = data.users.find((u) => (u.email || "").toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function teardown() {
  const user = await findUser();
  if (!user) return console.log("No demo account found. Nothing to remove.");
  if (flag("--dry-run")) return console.log(`Would erase the demo account ${email}.`);
  const { error } = await admin.rpc("erase_account", { p_user_id: user.id });
  if (error) fail(`could not erase the account: ${error.message}`);
  console.log(`Erased ${email}. Uploaded files, if any, are removed by the next deletion run.`);
}

function passwordFile() {
  return option("--password-file") || path.join(homedir(), "oneledger-demo-account-password.txt");
}

const day = 24 * 60 * 60 * 1000;
const now = Date.now();
const ago = (days, hour = 10) => {
  const d = new Date(now - days * day);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString();
};

// Invented people and shops. Amounts are whole Rwandan francs.
const TRANSACTIONS = [
  ["money_received", "in", 450000, 0, "Salary (sample)", 19],
  ["merchant_payment", "out", 18500, 0, "Fresh Market (sample)", 17],
  ["send_money", "out", 30000, 300, "Aline (sample)", 15],
  ["airtime", "out", 2000, 0, "Airtime (sample)", 14],
  ["merchant_payment", "out", 42000, 0, "Kigali Power (sample)", 12],
  ["money_received", "in", 25000, 0, "Eric (sample)", 10],
  ["merchant_payment", "out", 9700, 0, "Corner Cafe (sample)", 8],
  ["send_money", "out", 50000, 500, "Landlord (sample)", 6],
  ["merchant_payment", "out", 15200, 0, "Fresh Market (sample)", 3],
  ["airtime", "out", 1000, 0, "Airtime (sample)", 1],
];

async function seed() {
  let user = await findUser();
  const plan = `${user ? "Reuse" : "Create"} ${email}; add a MoMo and a cash account, ${TRANSACTIONS.length} transactions, one budget and one goal.`;
  if (flag("--dry-run")) return console.log(`Dry run on ${host}: ${plan}`);

  let password = process.env.DEMO_PASSWORD;
  if (!user) {
    const generated = !password;
    password ||= randomBytes(18).toString("base64url");
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) fail(`could not create the account: ${error.message}`);
    user = data.user;
    if (generated) {
      const file = passwordFile();
      writeFileSync(file, `${email}\n${password}\n`, { mode: 0o600 });
      console.log(`Password saved to ${file} (readable only by you).`);
    }
  } else if (!password) {
    fail("the account already exists: set DEMO_PASSWORD to its password to add data to it");
  }

  const me = createClient(url, anonKey, quiet);
  const { error: signInError } = await me.auth.signInWithPassword({ email, password });
  if (signInError) fail(`could not sign in as the demo user: ${signInError.message}`);

  const { data: membership, error: wsError } = await me
    .from("workspace_memberships").select("workspace_id")
    .eq("user_id", user.id).eq("role", "owner").eq("status", "active").limit(1).maybeSingle();
  if (wsError || !membership) fail("could not find the account's Personal Space");
  const workspaceId = membership.workspace_id;

  const { count } = await me.from("transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  if ((count ?? 0) > 0) return console.log("The demo account already has transactions. Nothing added.");

  const accounts = {};
  for (const [key, name, provider] of [["momo", "MTN MoMo (Primary)", "mtn_momo"], ["cash", "Cash", "other"]]) {
    const { data, error } = await me.from("accounts")
      .insert({ workspace_id: workspaceId, name, provider, currency: "RWF" }).select("id").single();
    if (error) fail(`could not add the ${name} account: ${error.message}`);
    accounts[key] = data.id;
  }

  for (const [type, direction, amount, fee, who, daysAgo] of TRANSACTIONS) {
    const { error } = await me.rpc("create_manual_transaction", {
      p_account_id: accounts.momo, p_transaction_type: type, p_direction: direction,
      p_amount_minor: amount, p_fee_minor: fee, p_occurred_at: ago(daysAgo),
      p_counterparty_name: who, p_notes: null,
    });
    if (error) fail(`could not add a transaction: ${error.message}`);
  }
  const { error: cashError } = await me.rpc("create_manual_transaction", {
    p_account_id: accounts.cash, p_transaction_type: "money_received", p_direction: "in",
    p_amount_minor: 20000, p_fee_minor: 0, p_occurred_at: ago(5), p_counterparty_name: "Cash gift (sample)", p_notes: null,
  });
  if (cashError) fail(`could not add a cash transaction: ${cashError.message}`);

  const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  const iso = (d) => d.toISOString().slice(0, 10);
  const budgetId = randomUUID();
  const created = await me.rpc("create_budget_draft", {
    p_operation_id: budgetId, p_workspace_id: workspaceId, p_name: "Monthly budget (sample)", p_currency: "RWF",
    p_period_start: iso(start), p_period_end: iso(end), p_income_minor: "450000", p_income_frequency: "monthly",
    p_percentages: { ESSENTIALS: 50, INVESTING: 10, EMERGENCY: 10, WANTS: 30 },
  });
  if (created.error) fail(`could not create the budget: ${created.error.message}`);
  const plan2 = await me.rpc("edit_budget_allocations", { p_workspace_id: workspaceId, p_budget_id: budgetId });
  if (plan2.error) fail(`could not read the budget: ${plan2.error.message}`);
  const activated = await me.rpc("activate_budget_draft", {
    p_workspace_id: workspaceId, p_budget_id: budgetId, p_expected_revision: plan2.data.revision,
  });
  if (activated.error) fail(`could not activate the budget: ${activated.error.message}`);

  const goal = await me.from("financial_goals").insert({
    id: randomUUID(), workspace_id: workspaceId, created_by: user.id, name: "Emergency fund (sample)",
    description: null, goal_type: "emergency_fund", currency: "RWF", target_amount_minor: "300000",
    target_date: iso(new Date(now + 180 * day)),
  });
  if (goal.error) fail(`could not add the goal: ${goal.error.message}`);

  console.log(`Done on ${host}: ${email} has 2 accounts, ${TRANSACTIONS.length + 1} transactions, 1 budget and 1 goal.`);
}

await (flag("--teardown") ? teardown() : seed());
