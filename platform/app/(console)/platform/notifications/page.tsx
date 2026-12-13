import { Flash } from "../../../../components/ui/Flash";
import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, StatusPill, buttonCls, ghostButtonCls, type Tone } from "../../../../components/ui/primitives";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { formatCount } from "../../../../lib/format";
import { decideCampaign, decideTemplate, saveCampaign, saveExperiment, setCampaignStatus, setControl, setExperimentStatus, submitCampaign, submitTemplate } from "./actions";
import { SubmitButton } from "../../../../components/ui/SubmitButton";

export const metadata = { title: "Notifications" };

type Overview = {
  window_days: number;
  definitions: Record<string, string>;
  controls: { key: string; enabled: boolean; limit: number | null }[];
  campaigns_by_status: Record<string, number>;
  by_campaign: { campaign_key: string; name: string; status: string; created: number; read: number; push_handed_off: number }[];
  suppressed_by_reason: Record<string, number>;
  users_opted_out_of_engagement: number;
  push_devices: { active: number; disabled_invalid: number };
  push_backlog: number;
};
type Campaign = {
  campaign_key: string; series: string; name: string; objective: string | null; status: string;
  requires_capability: string | null; capability_ready: boolean; locales: string[]; weekly_cap: number;
  cooldown_hours: number; created_by_me: boolean; audience: string; min_account_age_days: number;
  templates: { draft: number; pending_approval: number; approved: number };
};
type Template = {
  id: string; template_key: string; version: number; locale: string; campaign_key: string | null;
  title: string; body: string; destination: string; style: string; fold_voiced: boolean; status: string;
  translation_reviewed: boolean; problems: string[]; created_by_me: boolean;
};

type Experiment = {
  experiment_key: string; campaign_key: string; hypothesis: string; primary_metric: string; guardrails: string | null;
  control_pct: number; status: string; variants: { template_key: string; weight: number }[];
  results: { variant: string; assigned: number; created: number; read: number }[];
};

const TONE: Record<string, Tone> = { active: "positive", approved: "positive", pending_approval: "attention", paused: "attention", draft: "neutral", rejected: "danger", cancelled: "neutral", archived: "neutral", completed: "neutral", retired: "neutral" };
const AUDIENCE: Record<string, string> = {
  everyone: "Everyone eligible", not_activated: "No transaction yet", inactive_14d: "Not signed in for 14 days",
  inactive_30d: "Not signed in for 30 days", spending_up: "Spending clearly above recent weeks",
  test_users: "Test accounts only",
};
const REASON: Record<string, string> = {
  engagement_disabled: "Master switch off", user_opted_out: "User opted out", campaign_inactive: "Campaign not active",
  capability_unavailable: "Promoted feature not verified", weekly_cap: "Weekly cap", campaign_cap: "Campaign cap", cooldown: "Cooldown",
  quiet_hours: "Quiet hours", outside_window: "Outside send window", not_eligible: "Not eligible", no_template: "No template",
  experiment_control: "Experiment control group", no_personal_space: "No personal Space", duplicate: "Duplicate",
};

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const [ov, cs, ts, ex] = await Promise.all([
    consoleRpc<Overview>(session, "console_notification_overview", { p_days: 14 }),
    consoleRpc<Campaign[]>(session, "console_notification_campaigns"),
    consoleRpc<Template[]>(session, "console_notification_templates", { p_campaign_key: null }),
    consoleRpc<Experiment[]>(session, "console_notification_experiments"),
  ]);
  if (!ov.ok || !cs.ok || !ts.ok || !ex.ok) return (<><PageHeader title="Notifications" /><ErrorState message="Notification data could not be loaded." /></>);
  const o = ov.data;
  const author = can(session.access, "manage_notification_campaigns");
  const approver = can(session.access, "approve_notification_campaigns");
  const controller = can(session.access, "manage_notification_controls");
  const pendingTemplates = ts.data.filter((t) => t.status === "pending_approval");
  const suppressed = Object.entries(o.suppressed_by_reason).reduce((a, [, n]) => a + n, 0);

  return (
    <>
      <PageHeader title="Notifications" subtitle="Optional campaigns, templates, approvals and safety switches. Everything is off until switched on here, and no customer, amount or message history is shown: counts only." />
      <Flash ok={sp.ok} err={sp.err} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Campaigns active" value={formatCount(o.campaigns_by_status.active ?? 0)} hint={`${formatCount(o.campaigns_by_status.pending_approval ?? 0)} awaiting approval`} />
        <KpiCard label={`Suppressed (${o.window_days} d)`} value={formatCount(suppressed)} hint="Optional messages deliberately not sent" />
        <KpiCard label="Opted out of tips" value={formatCount(o.users_opted_out_of_engagement)} />
        <KpiCard label="Phones (active / invalid)" value={`${formatCount(o.push_devices.active)} / ${formatCount(o.push_devices.disabled_invalid)}`} hint={`${formatCount(o.push_backlog)} pushes waiting`} />
      </div>

      <Card title="Safety switches" subtitle="Turning a switch off takes effect at the next message and at push dispatch. A push already handed to the provider cannot be recalled." className="mb-4" padded={false}>
        <div className="p-1"><DataTable caption="Notification controls" columns={["Switch", "State", "Change"]}>
          {o.controls.map((c) => (
            <tr key={c.key}>
              <td className="px-3 py-2.5 font-mono text-xs">{c.key}{c.limit !== null ? <span className="ml-2 text-text-3">limit {c.limit}</span> : null}</td>
              <td className="px-3 py-2.5"><StatusPill tone={c.enabled ? "positive" : "neutral"}>{c.enabled ? "On" : "Off"}</StatusPill></td>
              <td className="px-3 py-2.5">
                {controller ? (
                  <form action={setControl}>
                    <input type="hidden" name="key" value={c.key} />
                    <input type="hidden" name="enabled" value={String(!c.enabled)} />
                    <SubmitButton className={c.enabled ? ghostButtonCls : buttonCls}>{c.enabled ? "Turn off" : "Turn on"}</SubmitButton>
                  </form>
                ) : <span className="text-xs text-text-3">Platform Owner only</span>}
              </td>
            </tr>
          ))}
        </DataTable></div>
      </Card>

      <Card title="Campaigns" subtitle="Draft, submit, then a different person approves. A campaign that promotes a feature cannot send until that feature is marked verified above." className="mb-4" padded={false}>
        {cs.data.length === 0 ? <EmptyState message="No campaigns yet." /> : (
          <div className="p-1"><DataTable caption="Campaigns" columns={["Campaign", "Status", "Templates", "Created / read / push (14 d)", "Actions"]}>
            {cs.data.map((c) => {
              const m = o.by_campaign.find((x) => x.campaign_key === c.campaign_key);
              return (
                <tr key={c.campaign_key} className="align-top">
                  <td className="px-3 py-2.5">{c.name}<div className="text-xs text-text-3">{c.series} · max {c.weekly_cap}/week · {c.locales.join(", ")}</div><div className="text-xs text-text-3">Audience: {AUDIENCE[c.audience] ?? c.audience} · accounts at least {c.min_account_age_days} days old</div>
                    {c.requires_capability && !c.capability_ready ? <div className="text-xs text-attention">Waiting on {c.requires_capability}</div> : null}</td>
                  <td className="px-3 py-2.5"><StatusPill tone={TONE[c.status] ?? "neutral"}>{c.status.replace("_", " ")}</StatusPill></td>
                  <td className="px-3 py-2.5 text-xs text-text-2">{c.templates.approved} approved · {c.templates.pending_approval} pending · {c.templates.draft} draft</td>
                  <td className="px-3 py-2.5 tabular-nums text-xs text-text-2">{m ? `${m.created} / ${m.read} / ${m.push_handed_off}` : "0 / 0 / 0"}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-2">
                      {author && c.status === "draft" ? <Act action={submitCampaign} k={c.campaign_key} label="Submit for approval" /> : null}
                      {approver && c.status === "pending_approval" && !c.created_by_me ? (
                        <><Act action={decideCampaign} k={c.campaign_key} name="decision" value="approve" label="Approve" primary /><Act action={decideCampaign} k={c.campaign_key} name="decision" value="reject" label="Reject" /></>
                      ) : null}
                      {approver && c.status === "pending_approval" && c.created_by_me ? <span className="text-xs text-text-3">You worked on this; another Owner approves</span> : null}
                      {author && c.status === "approved" ? <Act action={setCampaignStatus} k={c.campaign_key} name="status" value="active" label="Turn on" primary /> : null}
                      {author && c.status === "active" ? <Act action={setCampaignStatus} k={c.campaign_key} name="status" value="paused" label="Pause" /> : null}
                      {author && c.status === "paused" ? <Act action={setCampaignStatus} k={c.campaign_key} name="status" value="active" label="Resume" primary /> : null}
                      {author && ["approved", "active", "paused"].includes(c.status) ? <Act action={setCampaignStatus} k={c.campaign_key} name="status" value="cancelled" label="Cancel" /> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </DataTable></div>
        )}
        {author ? (
          <form action={saveCampaign} className="grid grid-cols-1 gap-2 border-t border-border p-3 text-sm sm:grid-cols-3">
            <input name="campaign_key" placeholder="campaign_key" required className="rounded border border-border bg-surface px-2 py-1" />
            <input name="name" placeholder="Name" required className="rounded border border-border bg-surface px-2 py-1 sm:col-span-2" />
            <select name="series" defaultValue="financial_awareness" aria-label="Series" className="rounded border border-border bg-surface px-2 py-1">
              {["money_moments", "fold_says", "small_wins", "did_you_know", "your_money_your_story", "after_hours", "financial_awareness", "activation", "reengagement"].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <select name="audience" defaultValue="everyone" aria-label="Audience" className="rounded border border-border bg-surface px-2 py-1">
              {Object.entries(AUDIENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input name="min_account_age_days" type="number" min={0} max={3650} defaultValue={0} aria-label="Minimum account age in days" className="rounded border border-border bg-surface px-2 py-1" />
            <input name="objective" placeholder="Objective" className="rounded border border-border bg-surface px-2 py-1 sm:col-span-3" />
            <SubmitButton className={buttonCls}>Save draft campaign</SubmitButton>
            <span className="text-xs text-text-3 sm:col-span-2">Saving an existing draft edits it. Only drafts are editable; a live campaign needs a new draft.</span>
          </form>
        ) : null}
      </Card>

      <Card title={`Templates awaiting approval (${pendingTemplates.length})`} subtitle="Copy is frozen once approved; an edit is a new version. Non-English copy needs a confirmed review." className="mb-4" padded={false}>
        {pendingTemplates.length === 0 ? <EmptyState message="Nothing is waiting." /> : (
          <div className="p-1"><DataTable caption="Pending templates" columns={["Template", "Wording (preview, not exact device rendering)", "Decision"]}>
            {pendingTemplates.map((t) => (
              <tr key={t.id} className="align-top">
                <td className="px-3 py-2.5 font-mono text-xs">{t.template_key} v{t.version}<div className="text-text-3">{t.locale} · {t.style}{t.fold_voiced ? " · Fold" : ""}</div></td>
                <td className="max-w-md px-3 py-2.5"><div className="text-sm font-medium">{t.title}</div><div className="text-sm text-text-2">{t.body}</div><div className="text-xs text-text-3">Opens: {t.destination}</div>
                  {t.problems.length ? <div className="text-xs text-danger">Problems: {t.problems.join(", ")}</div> : null}</td>
                <td className="px-3 py-2.5">
                  {approver && !t.created_by_me ? (
                    <form action={decideTemplate} className="flex flex-col gap-2">
                      <input type="hidden" name="id" value={t.id} />
                      {t.locale !== "en" ? <label className="text-xs text-text-2"><input type="checkbox" name="translation_reviewed" /> A fluent reviewer checked this translation</label> : null}
                      <div className="flex gap-2"><SubmitButton name="decision" value="approve" className={buttonCls}>Approve</SubmitButton><SubmitButton name="decision" value="reject" className={ghostButtonCls}>Reject</SubmitButton></div>
                    </form>
                  ) : <span className="text-xs text-text-3">{t.created_by_me ? "You wrote or submitted this; another Owner approves" : "Waiting for a Platform Owner"}</span>}
                </td>
              </tr>
            ))}
          </DataTable></div>
        )}
      </Card>

      <Card title="Library" subtitle="Draft templates can be submitted for approval." className="mb-4" padded={false}>
        <div className="p-1"><DataTable caption="Templates" columns={["Template", "Wording", "Status", ""]}>
          {ts.data.filter((t) => t.status !== "pending_approval").slice(0, 80).map((t) => (
            <tr key={t.id} className="align-top">
              <td className="px-3 py-2 font-mono text-xs">{t.template_key} v{t.version}<div className="text-text-3">{t.campaign_key} · {t.locale}</div></td>
              <td className="max-w-md px-3 py-2 text-sm">{t.title} <span className="text-text-3">— {t.body}</span></td>
              <td className="px-3 py-2"><StatusPill tone={TONE[t.status] ?? "neutral"}>{t.status.replace("_", " ")}</StatusPill></td>
              <td className="px-3 py-2">{author && t.status === "draft" ? <Act action={submitTemplate} k={t.id} idName="id" label="Submit" /> : null}</td>
            </tr>
          ))}
        </DataTable></div>
      </Card>

      <Card title="Experiments" subtitle="Each experiment holds back a control group that is sent nothing. Counts only: a read is observed in the app and does not prove the message caused anything." className="mb-4" padded={false}>
        {ex.data.length === 0 ? <EmptyState message="No experiments yet." /> : (
          <div className="p-1"><DataTable caption="Experiments" columns={["Experiment", "Results by variant", "Status", ""]}>
            {ex.data.map((e) => (
              <tr key={e.experiment_key} className="align-top">
                <td className="px-3 py-2 text-sm"><span className="font-mono text-xs">{e.experiment_key}</span><div className="text-text-3">{e.campaign_key} · control {e.control_pct}%</div><div className="max-w-xs text-xs text-text-2">{e.hypothesis}</div></td>
                <td className="px-3 py-2 text-xs">{e.results.length === 0 ? <span className="text-text-3">No one assigned yet</span> : e.results.map((r) => (<div key={r.variant} className="flex justify-between gap-4"><span className="font-mono">{r.variant}</span><span className="tabular-nums">{formatCount(r.assigned)} assigned · {formatCount(r.created)} sent · {formatCount(r.read)} read</span></div>))}</td>
                <td className="px-3 py-2"><StatusPill tone={e.status === "running" ? "positive" : "neutral"}>{e.status}</StatusPill></td>
                <td className="px-3 py-2">{author ? (
                  <div className="flex gap-2">
                    {e.status === "draft" ? <Act action={setExperimentStatus} k={e.experiment_key} idName="experiment_key" name="status" value="running" label="Start" primary /> : null}
                    {e.status === "running" ? <Act action={setExperimentStatus} k={e.experiment_key} idName="experiment_key" name="status" value="stopped" label="Stop" /> : null}
                    {e.status === "running" ? <Act action={setExperimentStatus} k={e.experiment_key} idName="experiment_key" name="status" value="completed" label="Complete" /> : null}
                  </div>) : null}</td>
              </tr>
            ))}
          </DataTable></div>
        )}
        {author ? (
          <form action={saveExperiment} className="grid grid-cols-1 gap-2 border-t border-border p-3 text-sm sm:grid-cols-2">
            <input name="experiment_key" placeholder="experiment_key" required className="rounded border border-border bg-surface px-2 py-1" />
            <input name="campaign_key" placeholder="campaign_key" required className="rounded border border-border bg-surface px-2 py-1" />
            <input name="variants" placeholder="template keys, comma separated" required className="rounded border border-border bg-surface px-2 py-1 sm:col-span-2" />
            <input name="hypothesis" placeholder="Hypothesis (at least 10 characters)" required minLength={10} className="rounded border border-border bg-surface px-2 py-1 sm:col-span-2" />
            <input name="primary_metric" placeholder="Primary metric, e.g. read rate" required minLength={3} className="rounded border border-border bg-surface px-2 py-1" />
            <input name="control_pct" type="number" min={0} max={90} defaultValue={10} className="rounded border border-border bg-surface px-2 py-1" aria-label="Control group percent" />
            <input name="guardrails" placeholder="Guardrails (optional)" className="rounded border border-border bg-surface px-2 py-1 sm:col-span-2" />
            <SubmitButton className={buttonCls}>Save draft experiment</SubmitButton>
          </form>
        ) : null}
      </Card>

      <Card title="Why optional messages were not sent" subtitle={`Last ${o.window_days} days. ${o.definitions.push_handed_off}`}>
        {Object.keys(o.suppressed_by_reason).length === 0 ? <EmptyState message="No suppressions recorded." /> : (
          <ul className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
            {Object.entries(o.suppressed_by_reason).map(([r, n]) => (<li key={r} className="flex justify-between"><span className="text-text-2">{REASON[r] ?? r}</span><span className="tabular-nums">{formatCount(n)}</span></li>))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Act({ action, k, label, name, value, primary, idName = "campaign_key" }: {
  action: (f: FormData) => Promise<void>; k: string; label: string; name?: string; value?: string; primary?: boolean; idName?: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name={idName} value={k} />
      <SubmitButton name={name} value={value} className={primary ? buttonCls : ghostButtonCls}>{label}</SubmitButton>
    </form>
  );
}
