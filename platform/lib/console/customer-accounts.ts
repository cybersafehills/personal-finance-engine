// Pausing, suspending and deleting customer accounts (console_customer_action). The database
// decides who may do this and what is allowed; this file holds labels and input checks.
import { accessEnd } from "./access-grants.ts";

export const MAX_SELECTED = 25;

export const ACTIONS = {
  pause: { label: "Pause until a date", done: "paused", effect: "Signs them out and blocks sign-in. It ends by itself after the last day." },
  suspend: { label: "Suspend", done: "suspended", effect: "Signs them out and blocks sign-in until you reactivate them." },
  reactivate: { label: "Reactivate", done: "reactivated", effect: "Lets them sign in again, and undoes a deletion scheduled from this console." },
  delete: { label: "Delete after 30 days", done: "scheduled for deletion", effect: "Blocks them now and erases their data in 30 days. Reactivate to undo it before then." },
  delete_now: { label: "Delete now", done: "erased", effect: "Erases the account and all its data at once. This cannot be undone." },
} as const;
export type CustomerAction = keyof typeof ACTIONS;
export const isCustomerAction = (v: string): v is CustomerAction => Object.hasOwn(ACTIONS, v);

/** Deletions have to be confirmed by typing this word. */
export const confirmWord = (action: CustomerAction): string | null =>
  action === "delete" ? "DELETE" : action === "delete_now" ? "ERASE" : null;

export type CustomerStatus = "active" | "paused" | "suspended" | "deleting";
export const STATUS: Record<CustomerStatus, { label: string; tone: "positive" | "attention" | "danger" }> = {
  active: { label: "active", tone: "positive" },
  paused: { label: "paused", tone: "attention" },
  suspended: { label: "suspended", tone: "attention" },
  deleting: { label: "being deleted", tone: "danger" },
};
export const customerStatus = (s: string) => STATUS[s as CustomerStatus] ?? { label: s, tone: "attention" as const };

export type Outcome = { id: string; name: string; error: string | null };
export type ActionResult = { action: CustomerAction; outcomes: Outcome[] } | { problem: string } | null;

export type ActionRequest = { action: CustomerAction; ids: string[]; reason: string; until: string | null };

/** Checks a submitted form before any customer is touched. */
export function readActionForm(form: FormData, now: Date): ActionRequest | { problem: string } {
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const action = text("action");
  if (!isCustomerAction(action)) return { problem: "Choose what to do." };
  const ids = [...new Set(form.getAll("id").map(String))];
  if (ids.length === 0) return { problem: "Select at least one user." };
  if (ids.length > MAX_SELECTED || ids.some((id) => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    return { problem: `Select up to ${MAX_SELECTED} users from the list.` };
  }
  const reason = text("reason");
  if (reason.length < 10 || reason.length > 500) return { problem: "Give a reason of 10 to 500 characters." };
  let until: string | null = null;
  if (action === "pause") {
    until = accessEnd("custom", text("until"), now)?.expiresAt ?? null;
    if (!until) return { problem: "Choose the last day of the pause. It must be today or later." };
  }
  const word = confirmWord(action);
  if (word && text("confirm") !== word) return { problem: `Type ${word} to confirm.` };
  return { action, ids, reason, until };
}

/** "3 users suspended. 1 was not changed." */
export function summarise(action: CustomerAction, outcomes: Outcome[]): string {
  const ok = outcomes.filter((o) => !o.error).length;
  const failed = outcomes.length - ok;
  const users = (n: number) => `${n} ${n === 1 ? "user" : "users"}`;
  return [
    ok ? `${users(ok)} ${ACTIONS[action].done}.` : "Nothing was changed.",
    ok && failed ? `${users(failed)} not changed.` : "",
  ].filter(Boolean).join(" ");
}
