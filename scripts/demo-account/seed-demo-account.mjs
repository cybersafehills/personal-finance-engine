#!/usr/bin/env node
// Creates the App Review demo account with invented sample data, or removes it.
// The account owns two Spaces: "Demo Personal" and "Demo Business".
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
//   SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY   (required)
//   SUPABASE_URL    default http://127.0.0.1:54321, the local database
//   DEMO_EMAIL      default contact+appreview@cybersafehills.com
//   DEMO_PASSWORD   default: generated, written to --password-file, never printed
//
// It talks to the local database unless told otherwise. Any other database, the live
// one included, needs BOTH
//   --allow-production   and   --confirm <the demo email>
// so it cannot happen by accident. It never changes a plan: on Free each Space gets one
// wallet and its records, and no budget or goal, because Free has none. Once a Space has a
// paid plan, run it again (DEMO_PASSWORD set) and it adds the budget and goals. Two-step verification is left off on purpose:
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

const url = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = (process.env.DEMO_EMAIL || "contact+appreview@cybersafehills.com").trim().toLowerCase();
if (!anonKey || !serviceKey) fail("set SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY (and SUPABASE_URL if not the default local database)");

const host = new URL(url).hostname;
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(host);
if (!isLocal) {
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
const PERSONAL_CATEGORIES = {
  Housing: "ESSENTIALS", Food: "ESSENTIALS", Utilities: "ESSENTIALS", Transport: "ESSENTIALS", Health: "ESSENTIALS",
  Education: "INVESTING", "Rainy day": "EMERGENCY", "Eating out": "WANTS",
};
const BUSINESS_CATEGORIES = { Stock: "ESSENTIALS", Rent: "ESSENTIALS", Wages: "ESSENTIALS", Delivery: "ESSENTIALS", Utilities: "ESSENTIALS" };
// This month's spending is scaled to the day it is seeded. Most allocations are on
// pace for about 80% of their target; Wants is on pace to go over, so Plan shows both
// "On track" and "Watch" (from a fifth of the way into the month).
const share = (allocation, part) =>
  Math.max(500, Math.round((INCOME * PERCENT[allocation] / 100 * elapsed * 0.8 * part) / 500) * 500);

// Invented people and shops. Amounts are whole Rwandan francs.
function personalRows() {
  const out = (account, category, part, who, position, type = "merchant_payment") =>
    ({ account, category, direction: "out", type, amount: share(PERSONAL_CATEGORIES[category], part), who, at: thisMonth(position) });
  const list = [
    { account: "main", category: "Income", direction: "in", type: "money_received", amount: INCOME, who: "Salary", at: thisMonth(0.05) },
    out("main", "Housing", 0.55, "House rent", 0.12, "send_money"),
    out("main", "Food", 0.17, "Fresh Market", 0.28),
    out("main", "Utilities", 0.12, "Electricity", 0.4, "bill_payment"),
    out("main", "Education", 1, "School materials", 0.5),
    out("main", "Rainy day", 1, "Savings group", 0.58, "send_money"),
    out("main", "Eating out", 0.975, "Corner Cafe", 0.7),
    out("cash", "Transport", 0.07, "Bus card", 0.8, "other"),
    out("main", "Eating out", 0.4, "Lunch with team", 0.9),
    out("main", "Health", 0.09, "Pharmacy", 0.99),
  ];
  for (const m of [1, 2]) {
    list.push(
      { account: "main", category: "Income", direction: "in", type: "money_received", amount: INCOME, who: "Salary", at: earlier(m, 2) },
      { account: "main", category: "Housing", direction: "out", type: "send_money", amount: 180000, who: "House rent", at: earlier(m, 4) },
      { account: "main", category: "Food", direction: "out", type: "merchant_payment", amount: m === 1 ? 61000 : 90000, who: "Fresh Market", at: earlier(m, 12) },
      { account: "main", category: "Utilities", direction: "out", type: "bill_payment", amount: 30000, who: "Electricity", at: earlier(m, 19) },
    );
  }
  return list;
}

/** A small invented shop: sales in, stock, rent, wages, delivery and power out. */
function businessRows() {
  const list = [
    ["Sales", "in", "money_received", 285000, "Shop sales", 0.08],
    ["Stock", "out", "send_money", 140000, "Wholesale supplier", 0.15],
    ["Rent", "out", "send_money", 120000, "Shop rent", 0.22],
    ["Sales", "in", "money_received", 312000, "Shop sales", 0.36],
    ["Delivery", "out", "merchant_payment", 18000, "Moto delivery", 0.45],
    ["Sales", "in", "money_received", 96000, "Office order", 0.55],
    ["Stock", "out", "send_money", 165000, "Wholesale supplier", 0.64],
    ["Utilities", "out", "bill_payment", 27000, "Electricity", 0.72],
    ["Sales", "in", "money_received", 298000, "Shop sales", 0.84],
    ["Wages", "out", "send_money", 150000, "Shop assistant", 0.95],
  ].map(([category, direction, type, amount, who, position]) => ({ account: "main", category, direction, type, amount, who, at: thisMonth(position) }));
  for (const m of [1, 2]) {
    for (const [category, direction, type, amount, who, date] of [
      ["Sales", "in", "money_received", m === 1 ? 910000 : 845000, "Shop sales", 6],
      ["Stock", "out", "send_money", m === 1 ? 330000 : 305000, "Wholesale supplier", 9],
      ["Rent", "out", "send_money", 120000, "Shop rent", 3],
      ["Wages", "out", "send_money", 150000, "Shop assistant", 27],
    ]) list.push({ account: "main", category, direction, type, amount, who, at: earlier(m, date) });
  }
  return list;
}

const SPACES = [
  {
    name: "Demo Personal", kind: "personal", wallet: "Mobile money", cash: "Cash", balance: 412500,
    categories: PERSONAL_CATEGORIES, rows: personalRows, budget: true,
    goals: [["Emergency fund", "emergency_fund", 1500000, 620000], ["New laptop", "planned_purchase", 800000, 350000]],
  },
  {
    name: "Demo Business", kind: "organization", wallet: "Shop mobile money", cash: null, balance: 1286000,
    categories: BUSINESS_CATEGORIES, rows: businessRows, budget: false,
    goals: [["Delivery bicycle", "planned_purchase", 450000, 180000]],
  },
];

async function seed() {
  let user = await findUser();
  if (flag("--dry-run")) {
    console.log(`Dry run on ${host}: ${user ? "reuse" : "create"} ${email}. Nothing was changed. It would hold:`);
    for (const s of SPACES) console.log(`- ${s.name}: one wallet and ${s.rows().length} records; ${s.budget ? `a budget (${iso(periodStart)} to ${iso(periodEnd)}) and ` : ""}${s.goals.length} goal(s) only if its plan allows them`);
    return;
  }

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

  for (const space of SPACES) await fill(me, user.id, space);
  console.log(`Done on ${host}: ${email}.`);
}

/** The Space's id, creating the business one the way the app does. */
async function openSpace(me, userId, space) {
  const { data, error } = await me.from("workspace_memberships").select("workspace_id, workspaces!inner(kind)")
    .eq("user_id", userId).eq("role", "owner").eq("status", "active").eq("workspaces.kind", space.kind).limit(1).maybeSingle();
  if (error) fail(`could not look up ${space.name}: ${error.message}`);
  if (!data && space.kind === "personal") fail("could not find the account's Personal Space");
  if (!data) {
    const made = await me.rpc("create_organization_workspace", { p_name: space.name });
    if (made.error) fail(`could not create ${space.name}: ${made.error.message}`);
    return made.data;
  }
  // Signed-in people cannot edit a Space directly (20270421000000), so the service key names it.
  // The id comes from the demo user's own membership above, so it can only be theirs.
  const renamed = await admin.from("workspaces").update({ name: space.name }).eq("id", data.workspace_id).select("id").single();
  if (renamed.error) fail(`could not name ${space.name}: ${renamed.error.message}`);
  return data.workspace_id;
}

async function countOf(me, table, workspaceId, status) {
  let query = me.from(table).select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  if (status) query = query.eq("status", status);
  const { count, error } = await query;
  if (error) fail(`could not check for existing ${table}: ${error.message}`);
  return count ?? 0;
}

async function fill(me, userId, space) {
  const workspaceId = await openSpace(me, userId, space);
  const { data: plan, error: planError } = await me.rpc("plan_limit_status", { p_workspace_id: workspaceId });
  if (planError) fail(`could not read the plan of ${space.name}: ${planError.message}`);
  // What the plan allows now. Where limits are not enforced (a new local database) everything is.
  const allows = (kind, wanted) => !plan.enforced || !plan.limits[kind] || plan.limits[kind].limit - plan.limits[kind].used >= wanted;

  const added = [];
  if (await countOf(me, "transactions", workspaceId) === 0) added.push(await addRecords(me, workspaceId, space, allows));
  else added.push("records already there");

  if (space.budget && await countOf(me, "budgets", workspaceId, "active") === 0) {
    if (allows("budgets", 1)) { await addBudget(me, workspaceId); added.push("a budget"); }
    else added.push(`no budget (the ${plan.plan} plan has none left)`);
  }
  if (await countOf(me, "financial_goals", workspaceId) === 0) {
    if (allows("goals", space.goals.length)) { await addGoals(me, userId, workspaceId, space.goals); added.push(`${space.goals.length} goal(s)`); }
    else added.push(`no goals (the ${plan.plan} plan has none left)`);
  }
  // The owner needs the id for the sandbox purchase list.
  console.log(`${space.name} (Space ${workspaceId}): ${added.join(", ")}.`);
}

async function addRecords(me, workspaceId, space, allows) {
  const data = space.rows();
  const accounts = {};
  for (const [key, name, provider] of [["main", space.wallet, "mtn_momo"], ["cash", space.cash, "cash"]]) {
    if (!name || (key === "cash" && !allows("wallets", 2))) continue;
    // Through the wallet function, not a plain insert: it also creates the financial
    // source, without which "Import a statement" has no account to import into.
    const { data: id, error } = await me.rpc("create_supported_wallet",
      { p_workspace_id: workspaceId, p_name: name, p_provider: provider, p_currency: "RWF" });
    if (error) fail(`could not add the ${name} account: ${error.message}`);
    accounts[key] = id;
  }

  for (const [category, allocation_type] of Object.entries(space.categories)) {
    const { error } = await me.from("budget_category_mappings")
      .insert({ workspace_id: workspaceId, category, allocation_type, effective_from: "1970-01-01" });
    if (error) fail(`could not map the ${category} category: ${error.message}`);
  }

  for (const row of data) {
    const { data: id, error } = await me.rpc("create_manual_transaction", {
      p_account_id: accounts[row.account] ?? accounts.main, p_transaction_type: row.type, p_direction: row.direction,
      p_amount_minor: row.amount, p_fee_minor: 0, p_occurred_at: row.at,
      p_counterparty_name: row.who, p_notes: null,
    });
    if (error) fail(`could not add a transaction: ${error.message}`);
    const tagged = await admin.from("transactions").update({ category: row.category, category_source: "manual" }).eq("id", id);
    if (tagged.error) fail(`could not categorise a transaction: ${tagged.error.message}`);
  }

  // After the records, so Home opens on a balance and not on "No wallet balance available".
  const balance = await me.rpc("record_manual_balance_observation", { p_account_id: accounts.main, p_amount_minor: space.balance, p_as_of: new Date().toISOString() });
  if (balance.error) fail(`could not set the balance: ${balance.error.message}`);
  return `${Object.keys(accounts).length} wallet(s), ${data.length} records`;
}

async function addBudget(me, workspaceId) {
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
}

async function addGoals(me, userId, workspaceId, goals) {
  for (const [name, goal_type, target, saved] of goals) {
    const goalId = randomUUID();
    const goal = await me.from("financial_goals").insert({
      id: goalId, workspace_id: workspaceId, created_by: userId, name, goal_type, currency: "RWF",
      target_amount_minor: target, target_date: iso(new Date(now + 240 * day)),
    });
    if (goal.error) fail(`could not add the ${name} goal: ${goal.error.message}`);
    const paid = await me.from("goal_contributions").insert({ goal_id: goalId, workspace_id: workspaceId, amount_minor: saved, created_by: userId });
    if (paid.error) fail(`could not add progress to the ${name} goal: ${paid.error.message}`);
  }
}

await (flag("--teardown") ? teardown() : seed());
