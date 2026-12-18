import { draftPresentation, setPresentation } from "./actions";
import { can } from "../../../../lib/console/permissions";
import { Card, DataTable, EmptyState, ErrorState, PageHeader } from "../../../../components/ui/primitives";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { QUESTION_LABEL, QUESTION_NOTE, optionLabel, peopleText, shareText, type AnswerInsights } from "../../../../lib/console/onboarding-answers";

type Cohorts = {mature_completion_users:number;completed_users:number;paywall_users:number;retention:{day:number;eligible:number;returned:number}[]};
type Overview = { window_days: number; consented_profiles: number; events: { event: string; events: number; users: number }[]; selection: { plan: string; interval: string; users: number }[] };
export default async function GrowthOverview() {
  const session = await requireSession();
  const [result, configs, cohorts, answers] = await Promise.all([consoleRpc<Overview>(session, "console_growth_overview"), consoleRpc<{id:string;name:string;treatment_percent:number;question_order:string[];status:string}[]>(session,"console_growth_presentations"), consoleRpc<Cohorts>(session,"console_growth_cohorts"), consoleRpc<AnswerInsights>(session, "console_onboarding_answer_insights", { p_days: 90 })]);
  if (!result.ok) return <ErrorState message="Growth measurements could not be loaded or your role does not permit this view." />;
  const data = result.data;
  return <>
    <PageHeader title="Onboarding and activation" subtitle={`Last ${data.window_days} days. First-party measurements from people who opted in; never a count of all customers.`} />
    <Card title="Presentation governance">
      <p>Only the introductory paywall headline and optional-question order can vary. Required steps, prices, features, trials, access and disclosures are fixed. Question ordering applies to new flows; existing drafts keep their saved ordering. Treatment percentage varies only the paywall headline. Assignments stay stable for each person and configuration. No experiment is active by default.</p>
      {can(session.access,"manage_growth_presentation") ? <form action={draftPresentation} className="my-3 flex flex-wrap gap-3"><label>Name<input name="name" required minLength={3} maxLength={80} className="block border p-2" /></label><label>Treatment percentage (0–50)<input name="percent" type="number" min={0} max={50} defaultValue={0} required className="block border p-2" /></label><label>Optional-question order<select name="order" className="block border p-2"><option value="canonical">Challenges, goals, habits, accounts</option><option value="goals_first">Goals, challenges, habits, accounts</option></select></label><SubmitButton className="min-h-11 underline">Save draft</SubmitButton></form> : null}
      {configs.ok ? configs.data.map(item => <div key={item.id} className="my-3 border-t pt-3"><p>{item.name} · {item.status} · {item.treatment_percent}% treatment · {item.question_order.join(" → ")}</p>{can(session.access,"manage_growth_presentation") ? <form action={setPresentation}><input type="hidden" name="id" value={item.id}/><SubmitButton name="status" value={item.status === "active" ? "stopped" : "active"} className="min-h-11 underline">{item.status === "active" ? "Stop and use default" : "Approve activation / rollback to this version"}</SubmitButton></form> : null}</div>) : <p>Presentation configuration unavailable.</p>}
    </Card>
    {cohorts.ok ? <Card title="Consenting cohorts">
      <p>First measured start in the last 90 days defines cohort entry. Seven-day completion: {cohorts.data.completed_users} / {cohorts.data.mature_completion_users} mature users. Paywall reach within seven days: {cohorts.data.paywall_users} / {cohorts.data.mature_completion_users}.</p>
      <p>Completion denominators exclude starts less than seven days ago. D1/D7/D30 return means a measured app open in the corresponding 24-hour window; its denominator includes only users whose entire return window has elapsed. Times are server receipt times. This is app-open retention, not financial activity or subscription renewal.</p>
      {cohorts.data.retention.map(row => <p key={row.day}>D{row.day}: {row.returned} returned / {row.eligible} eligible{row.eligible === 0 ? " · insufficient mature data" : ""}</p>)}
    </Card> : null}
    {answers.ok ? <Card title="What people say in onboarding">
      <p>Last {answers.data.window_days} days. {answers.data.respondents === null ? `Fewer than ${answers.data.minimum_count} people answered, so nothing is shown yet.` : `${answers.data.respondents} people answered.`} Share is the part of those people who chose each answer.</p>
      <p>Only people who agreed to analytics are counted; counts under {answers.data.minimum_count} are hidden. Each person gives one intent, so when a single intent would be hidden the next-smallest is hidden too, and no count can be worked out from the others.</p>
    </Card> : <ErrorState message="Onboarding answers are not available yet, or your role does not permit this view." />}
    {answers.ok && answers.data.respondents !== null ? answers.data.questions.map(q => <Card key={q.question} title={QUESTION_LABEL[q.question] ?? q.question} padded={false}><DataTable caption={`${QUESTION_NOTE[q.question] ?? ""} People who chose each answer, last ${answers.data.window_days} days`} columns={["Answer", "People", "Share"]}>{q.options.map(o => <tr key={o.id}><td className="p-3">{optionLabel(q.question, o.id)}</td><td className="p-3">{peopleText(o.people, answers.data.minimum_count)}</td><td className="p-3">{shareText(o.share)}</td></tr>)}</DataTable></Card>) : null}
    <Card title="Measurement coverage"><p>{data.consented_profiles} profiles currently permit measurement. An empty funnel means no measured events. It does not mean no activity.</p><p>Users are distinct per event within this window. Event reach is not a conversion rate: events may originate in different cohorts. No revenue, trial or purchase success is inferred from a screen view.</p></Card>
    {data.events.length ? <Card title="Measured event reach" padded={false}><DataTable caption="Distinct consenting users per event, last 30 days" columns={["Event", "Events", "Users"]}>{data.events.map(row => <tr key={row.event}><td className="p-3">{row.event}</td><td className="p-3">{row.events}</td><td className="p-3">{row.users}</td></tr>)}</DataTable></Card> : <EmptyState message="No measured onboarding events yet." />}
    {data.selection.length ? <Card title="Saved plan interest" padded={false}><DataTable caption="Saved selections from consenting profiles, not purchases" columns={["Plan", "Interval", "People"]}>{data.selection.map(row => <tr key={`${row.plan}-${row.interval}`}><td className="p-3">{row.plan}</td><td className="p-3">{row.interval}</td><td className="p-3">{row.users}</td></tr>)}</DataTable></Card> : null}
  </>;
}
