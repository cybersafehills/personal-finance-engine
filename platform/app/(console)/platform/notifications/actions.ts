"use server";

import { requireSession } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";

const BASE = "/platform/notifications";
const UUID = /^[0-9a-f-]{36}$/i;
const KEY = /^[a-z][a-z0-9_.]{2,60}$/;
const TEMPLATE_KEY = /^[a-z0-9][a-z0-9_.-]{2,80}$/;
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").slice(0, max);

// Every action is a thin call to a console_notification_* RPC. The database
// re-checks staff, MFA, permission, separation of duties and the lifecycle;
// the checks here only give a friendlier message for obvious mistakes.

export async function saveTemplate(form: FormData) {
  const session = await requireSession();
  const key = str(form, "template_key", 80);
  const campaign = str(form, "campaign_key", 60);
  if (!TEMPLATE_KEY.test(key) || !KEY.test(campaign)) back(BASE, "err", "Use lower-case letters, numbers and underscores for the keys.");
  const { error } = await session.supabase.rpc("console_notification_template_save", {
    p_template_key: key,
    p_locale: str(form, "locale", 2),
    p_campaign_key: campaign,
    p_title: str(form, "title", 65),
    p_body: str(form, "body", 178),
    p_destination: str(form, "destination", 30) || "overview",
    p_style: str(form, "style", 20) || "informative",
    p_fold_voiced: form.get("fold_voiced") === "on",
    p_priority: "low",
  });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : "Saved as a new draft version.");
}

export async function submitTemplate(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(BASE, "err", "Unknown template.");
  const { error } = await session.supabase.rpc("console_notification_template_submit", { p_id: id });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : "Submitted for approval.");
}

export async function decideTemplate(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  const decision = str(form, "decision", 10);
  if (!UUID.test(id) || !["approve", "reject"].includes(decision)) back(BASE, "err", "Unknown template.");
  const { error } = await session.supabase.rpc("console_notification_template_decide", {
    p_id: id,
    p_decision: decision,
    p_translation_reviewed: form.get("translation_reviewed") === "on",
  });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : decision === "approve" ? "Template approved." : "Template rejected.");
}

export async function submitCampaign(form: FormData) {
  const session = await requireSession();
  const key = str(form, "campaign_key", 60);
  if (!KEY.test(key)) back(BASE, "err", "Unknown campaign.");
  const { error } = await session.supabase.rpc("console_notification_campaign_submit", { p_campaign_key: key });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : "Campaign submitted for approval.");
}

export async function decideCampaign(form: FormData) {
  const session = await requireSession();
  const key = str(form, "campaign_key", 60);
  const decision = str(form, "decision", 10);
  if (!KEY.test(key) || !["approve", "reject"].includes(decision)) back(BASE, "err", "Unknown campaign.");
  const { error } = await session.supabase.rpc("console_notification_campaign_decide", { p_campaign_key: key, p_decision: decision });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : decision === "approve" ? "Campaign approved." : "Campaign rejected.");
}

export async function setCampaignStatus(form: FormData) {
  const session = await requireSession();
  const key = str(form, "campaign_key", 60);
  const status = str(form, "status", 20);
  if (!KEY.test(key) || !["active", "paused", "completed", "cancelled", "archived"].includes(status)) back(BASE, "err", "Unknown campaign.");
  const { error } = await session.supabase.rpc("console_notification_campaign_set_status", { p_campaign_key: key, p_status: status });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : `Campaign is now ${status}.`);
}

export async function setControl(form: FormData) {
  const session = await requireSession();
  const key = str(form, "key", 60);
  if (!KEY.test(key)) back(BASE, "err", "Unknown switch.");
  const { error } = await session.supabase.rpc("console_notification_set_control", {
    p_key: key,
    p_enabled: form.get("enabled") === "true",
    p_limit: null,
  });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : "Switch updated and audited.");
}

const EXP_KEY = /^[a-z][a-z0-9_]{2,60}$/;

export async function saveExperiment(form: FormData) {
  const session = await requireSession();
  const key = str(form, "experiment_key", 60);
  const campaign = str(form, "campaign_key", 60);
  const templates = str(form, "variants", 400).split(",").map((t) => t.trim()).filter(Boolean);
  const control = Number(str(form, "control_pct", 3) || "10");
  if (!EXP_KEY.test(key) || !KEY.test(campaign)) back(BASE, "err", "Use lower-case letters, numbers and underscores for the keys.");
  if (templates.length < 1 || templates.length > 5 || templates.some((t) => !TEMPLATE_KEY.test(t))) back(BASE, "err", "List 1–5 template keys, separated by commas.");
  if (!Number.isInteger(control) || control < 0 || control > 90) back(BASE, "err", "The control group must be 0–90%.");
  const { error } = await session.supabase.rpc("console_notification_experiment_save", {
    p_experiment_key: key,
    p_campaign_key: campaign,
    p_hypothesis: str(form, "hypothesis", 300),
    p_primary_metric: str(form, "primary_metric", 100),
    p_guardrails: str(form, "guardrails", 300) || null,
    p_control_pct: control,
    p_variants: templates.map((template_key) => ({ template_key, weight: 1 })),
  });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : "Experiment saved as a draft.");
}

export async function setExperimentStatus(form: FormData) {
  const session = await requireSession();
  const key = str(form, "experiment_key", 60);
  const status = str(form, "status", 20);
  if (!EXP_KEY.test(key) || !["running", "stopped", "completed"].includes(status)) back(BASE, "err", "Unknown experiment.");
  const { error } = await session.supabase.rpc("console_notification_experiment_set_status", { p_experiment_key: key, p_status: status });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : `Experiment is now ${status}.`);
}

const SERIES = ["money_moments", "fold_says", "small_wins", "did_you_know", "your_money_your_story", "after_hours", "financial_awareness", "activation", "reengagement"];
const AUDIENCES = ["everyone", "not_activated", "inactive_14d", "inactive_30d", "spending_up", "test_users"];

export async function saveCampaign(form: FormData) {
  const session = await requireSession();
  const key = str(form, "campaign_key", 60);
  const series = str(form, "series", 40);
  const audience = str(form, "audience", 20) || "everyone";
  const age = Number(str(form, "min_account_age_days", 5) || "0");
  if (!KEY.test(key)) back(BASE, "err", "Use lower-case letters, numbers and underscores for the key.");
  if (!SERIES.includes(series) || !AUDIENCES.includes(audience)) back(BASE, "err", "Choose a series and audience from the lists.");
  if (!Number.isInteger(age) || age < 0 || age > 3650) back(BASE, "err", "Account age must be 0–3650 days.");
  const { error } = await session.supabase.rpc("console_notification_campaign_save", {
    p_campaign_key: key,
    p_series: series,
    p_name: str(form, "name", 120),
    p_objective: str(form, "objective", 500) || null,
    p_min_account_age_days: age,
    p_audience: audience,
  });
  back(BASE, error ? "err" : "ok", error ? friendlyError(error.message) : "Saved as a draft campaign.");
}
