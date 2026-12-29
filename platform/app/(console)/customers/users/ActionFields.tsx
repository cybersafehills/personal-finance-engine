"use client";

import { useState } from "react";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { buttonCls, inputCls } from "../../../../components/ui/primitives";
import { ACTIONS, confirmWord, summarise, type ActionResult, type CustomerAction } from "../../../../lib/console/customer-accounts";

/** What to do, why, and the confirmation a deletion needs. Used by the list and the customer page. */
export function ActionFields({ actions, paying }: { actions: CustomerAction[]; paying: string[] }) {
  const [chosen, setAction] = useState<CustomerAction>(actions[0]);
  const action = actions.includes(chosen) ? chosen : actions[0];
  const word = confirmWord(action);
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
      <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Action</span>
        <select name="action" value={action} onChange={(e) => setAction(e.target.value as CustomerAction)} className={`${inputCls} w-full`}>
          {actions.map((a) => <option key={a} value={a}>{ACTIONS[a].label}</option>)}
        </select></label>
      {action === "pause" ? (
        <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Last day of the pause</span>
          <input type="date" name="until" required className={`${inputCls} w-full`} /></label>
      ) : null}
      <label className="text-sm md:col-span-4"><span className="mb-1 block text-text-2">Reason (at least 10 characters; staff only)</span>
        <input name="reason" required minLength={10} maxLength={500} className={`${inputCls} w-full`} /></label>
      {word ? (
        <label key={word} className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Type {word} to confirm</span>
          <input name="confirm" required pattern={word} title={word} autoComplete="off" className={`${inputCls} w-full`} /></label>
      ) : null}
      <p className={`text-sm md:col-span-6 ${word ? "text-danger-ink" : "text-text-3"}`}>{ACTIONS[action].effect}</p>
      {paying.length > 0 && action !== "reactivate" ? (
        <p className="text-sm text-attention-ink md:col-span-6">
          {paying.join(", ")}: has a store subscription. This does not stop the store charging; only the customer can cancel it.
        </p>
      ) : null}
      <div className="md:col-span-6"><SubmitButton className={buttonCls}>{ACTIONS[action].label}</SubmitButton></div>
    </div>
  );
}

export function ActionOutcome({ result }: { result: ActionResult }) {
  if (!result) return null;
  if ("problem" in result) return <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger-ink">{result.problem}</p>;
  const refused = result.outcomes.filter((o) => o.error);
  return (
    <div role={refused.length ? "alert" : "status"} className={`rounded-control px-3 py-2.5 text-sm ${refused.length ? "bg-attention-soft text-attention-ink" : "bg-positive-soft text-positive-ink"}`}>
      <p className="font-medium">{summarise(result.action, result.outcomes)}</p>
      {refused.length > 0 ? <ul className="mt-1 list-disc pl-5">{refused.map((o) => <li key={o.id}>{o.name}: {o.error}</li>)}</ul> : null}
    </div>
  );
}
