#!/usr/bin/env node
// Creates the App Review demo account with invented sample data, or removes it.
//
//   node scripts/demo-account/seed-demo-account.mjs --dry-run
//   node scripts/demo-account/seed-demo-account.mjs
//   node scripts/demo-account/seed-demo-account.mjs --teardown
//
// --months N (default 2) sets how many calendar months the sample budget covers,
// so a review that runs into the next month does not open on an ended budget.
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
// Dates are Kigali dates (UTC+2), which is what the app's month and budget use.
const kigali = new Date(now + 2 * 60 * 60 * 1000);
const year = kigali.getUTCFullYear();
const month = kigali.getUTCMonth();
const dom = kigali.getUTCDate();
const iso = (d) => d.toISOString().slice(0, 10);
/** An instant `position` (0-1) of the way through the month so far. */
const thisMonth = (position) => {
  const start = Date.UTC(year, month, 1) - 2 * 60 * 60 * 1000;
  return new Date(start + Math.floor((now - start - 10 * 60 * 1000) * position)).toISOString();
};
const earlier = (monthsAgo, date) => new Date(Date.UTC(year, month - monthsAgo, date, 8, 15)).toISOString();

const months = Number(option("--months") || 2);
if (!Number.isInteger(months) || months < 1 || months > 3) fail("--months must be 1, 2 or 3");
const periodStart = new Date(Date.UTC(year, month, 1));
const periodEnd = new Date(Date.UTC(year, month + months, 0));
const periodDays = Math.round((periodEnd - periodStart) / day) + 1;
const elapsed = dom / periodDays;

const INCOME = 650000;
const PERCENT = { ESSENTIALS: 50, INVESTING: 15, EMERGENCY: 5, WANTS: 30 };
const CATEGORIES = {
  Housing: "ESSENTIALS", Food: "ESSENTIALS", Utilities: "ESSENTIALS", Transport: "ESSENTIALS", Health: "ESSENTIALS",
  Education: "INVESTING", "Rainy day": "EMERGENCY", "Eating out": "WANTS",
};
// This month's spending is scaled to the day it is seeded. Most allocations are on
// pace for about 80% of their target; Wants is on pace to go over, so Plan shows both
// "On track" and "Watch" (from a fifth of the way into the month).
const share = (allocation, part) =>
  Math.max(500, Math.round((INCOME * PERCENT[allocation] / 100 * elapsed * 0.8 * part) / 500) * 500);

// Invented people and shops. Amounts are whole Rwandan francs.
function rows() {
  const out = (account, category, part, who, position, type = "merchant_payment") =>
    ({ account, category, direction: "out", type, amount: share(CATEGORIES[category], part), who, at: thisMonth(position) });
  const list = [
    { account: "momo", category: "Income", direction: "in", type: "money_received", amount: INCOME, who: "Salary", at: thisMonth(0.05) },
    out("momo", "Housing", 0.55, "House rent", 0.12, "send_money"),
    out("momo", "Food", 0.17, "Fresh Market", 0.28),
    out("momo", "Utilities", 0.12, "Electricity", 0.4, "bill_payment"),
    out("momo", "Education", 1, "School materials", 0.5),
    out("momo", "Rainy day", 1, "Savings group", 0.58, "send_money"),
    out("momo", "Eating out", 0.975, "Corner Cafe", 0.7),
    out("cash", "Transport", 0.07, "Bus card", 0.8, "other"),
    out("momo", "Eating out", 0.4, "Lunch with team", 0.9),
    out("momo", "Health", 0.09, "Pharmacy", 0.99),
  ];
  for (const m of [1, 2]) {
    list.push(
      { account: "momo", category: "Income", direction: "in", type: "money_received", amount: INCOME, who: "Salary", at: earlier(m, 2) },
      { account: "momo", category: "Housing", direction: "out", type: "send_money", amount: 180000, who: "House rent", at: earlier(m, 4) },
      { account: "momo", category: "Food", direction: "out", type: "merchant_payment", amount: m === 1 ? 61000 : 90000, who: "Fresh Market", at: earlier(m, 12) },
      { account: "momo", category: "Utilities", direction: "out", type: "bill_payment", amount: 30000, who: "Electricity", at: earlier(m, 19) },
    );
  }
  return list;
}

async function seed() {
  let user = await findUser();
  const data = rows();
  const summary = `2 accounts, ${data.length} transactions, one budget (${iso(periodStart)} to ${iso(periodEnd)}) and two goals with progress`;
  if (flag("--dry-run")) return console.log(`Dry run on ${host}: ${user ? "reuse" : "create"} ${email}; add ${summary}.`);

  let password = process.env.DEMO_PASSWORD;
  if (!user) {
    const generated = !password;
    password ||= randomBytes(18).toString("base64url");
    if (generated) {
      const file = passwordFile();
      if (existsSync(file)) fail(`${file} already exists. Move it away first so an older password is not overwritten.`);
      // Written before the account exists, so a created account always has a known password.
      writeFileSync(file, `${email}\n${password}\n`, { mode: 0o600, flag: "wx" });
      console.log(`Password saved to ${file} (readable only by you).`);
    }
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) fail(`could not create the account: ${created.error.message}`);
    user = created.data.user;
  } else if (!password) {
    fail("the account already exists: set DEMO_PASSWORD to its password, or run --teardown first");
  }

  const me = createClient(url, anonKey, quiet);
  const { error: signInError } = await me.auth.signInWithPassword({ email, password });
  if (signInError) fail(`could not sign in as the demo user: ${signInError.message}`);

  // Without this the app opens on the setup questions instead of Home.
  const profile = await admin.from("profiles").update({
    first_name: "Aline", last_name: "Uwase", country_code: "RW", preferred_currency: "RWF",
    timezone: "Africa/Kigali", onboarding_intent: "personal", onboarding_intent_at: new Date().toISOString(),
    onboarding_step: "completed", onboarding_completed_at: new Date().toISOString(),
  }).eq("id", user.id).select("id").single();
  if (profile.error) fail(`could not finish the account's setup: ${profile.error.message}`);

  const { data: membership, error: wsError } = await me
    .from("workspace_memberships").select("workspace_id")
    .eq("user_id", user.id).eq("role", "owner").eq("status", "active").limit(1).maybeSingle();
  if (wsError || !membership) fail("could not find the account's Personal Space");
  const workspaceId = membership.workspace_id;

  const { count, error: countError } = await me.from("transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  if (countError) fail(`could not check for existing data: ${countError.message}`);
  if ((count ?? 0) > 0) return console.log("The demo account already has transactions. Nothing added. To start again, run --teardown first.");

  const accounts = {};
  for (const [key, name, provider] of [["momo", "Mobile money", "mtn_momo"], ["cash", "Cash", "other"]]) {
    // Through the wallet function, not a plain insert: it also creates the financial
    // source, without which "Import a statement" has no account to import into.
    const { data: id, error } = await me.rpc("create_supported_wallet",
      { p_workspace_id: workspaceId, p_name: name, p_provider: key === "cash" ? "cash" : provider, p_currency: "RWF" });
    if (error) fail(`could not add the ${name} account: ${error.message}`);
    accounts[key] = id;
  }

  for (const [category, allocation_type] of Object.entries(CATEGORIES)) {
    const { error } = await me.from("budget_category_mappings")
      .insert({ workspace_id: workspaceId, category, allocation_type, effective_from: "1970-01-01" });
    if (error) fail(`could not map the ${category} category: ${error.message}`);
  }

  for (const row of data) {
    const { data: id, error } = await me.rpc("create_manual_transaction", {
      p_account_id: accounts[row.account], p_transaction_type: row.type, p_direction: row.direction,
      p_amount_minor: row.amount, p_fee_minor: 0, p_occurred_at: row.at,
      p_counterparty_name: row.who, p_notes: null,
    });
    if (error) fail(`could not add a transaction: ${error.message}`);
    const tagged = await admin.from("transactions").update({ category: row.category, category_source: "manual" }).eq("id", id);
    if (tagged.error) fail(`could not categorise a transaction: ${tagged.error.message}`);
  }

  const budgetId = randomUUID();
  const created = await me.rpc("create_budget_draft", {
    p_operation_id: budgetId, p_workspace_id: workspaceId, p_name: "Monthly budget", p_currency: "RWF",
    p_period_start: iso(periodStart), p_period_end: iso(periodEnd), p_income_minor: INCOME, p_income_frequency: "monthly",
    p_percentages: PERCENT,
  });
  if (created.error) fail(`could not create the budget: ${created.error.message}`);
  const draft = await me.rpc("edit_budget_allocations", { p_workspace_id: workspaceId, p_budget_id: budgetId });
  if (draft.error) fail(`could not read the budget: ${draft.error.message}`);
  const activated = await me.rpc("activate_budget_draft", {
    p_workspace_id: workspaceId, p_budget_id: budgetId, p_expected_revision: draft.data.revision,
  });
  if (activated.error) fail(`could not activate the budget: ${activated.error.message}`);

  for (const [name, goal_type, target, saved] of [["Emergency fund", "emergency_fund", 1500000, 620000], ["New laptop", "planned_purchase", 800000, 350000]]) {
    const goalId = randomUUID();
    const goal = await me.from("financial_goals").insert({
      id: goalId, workspace_id: workspaceId, created_by: user.id, name, goal_type, currency: "RWF",
      target_amount_minor: target, target_date: iso(new Date(now + 240 * day)),
    });
    if (goal.error) fail(`could not add the ${name} goal: ${goal.error.message}`);
    const paid = await me.from("goal_contributions").insert({ goal_id: goalId, workspace_id: workspaceId, amount_minor: saved, created_by: user.id });
    if (paid.error) fail(`could not add progress to the ${name} goal: ${paid.error.message}`);
  }

  console.log(`Done on ${host}: ${email} has ${summary}.`);
}

await (flag("--teardown") ? teardown() : seed());
