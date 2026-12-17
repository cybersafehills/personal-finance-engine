"use client";

import { useActionState } from "react";

import { SUPPORT_CATEGORIES, SUPPORT_WARNING, BODY_MAX, SUBJECT_MAX } from "../../lib/support/model";
import type { SupportFormState } from "../../app/settings/support/actions";

type Action = (prev: SupportFormState, form: FormData) => Promise<SupportFormState>;

const field =
  "min-h-11 w-full rounded-control border border-border-subtle bg-surface px-3 py-2 text-sm text-text-primary";
const primary =
  "min-h-11 rounded-button bg-accent px-4 text-sm font-medium text-on-accent disabled:opacity-60";

function ErrorLine({ id, error }: { id: string; error: string | null }) {
  // Always rendered so assistive technology announces the change.
  return (
    <p id={id} role="alert" className="min-h-5 text-sm text-attention">
      {error}
    </p>
  );
}

export function NewRequestForm({ action, clientToken }: { action: Action; clientToken: string }) {
  const [state, formAction, pending] = useActionState(action, { error: null });
  return (
    <form action={formAction} className="flex flex-col gap-4" aria-describedby="support-warning support-error">
      <input type="hidden" name="clientToken" value={clientToken} />
      <p id="support-warning" className="rounded-card border border-border-subtle bg-surface p-3 text-sm text-text-secondary">
        {SUPPORT_WARNING}
      </p>
      <label className="flex flex-col gap-1 text-sm font-medium text-text-primary">
        What is this about?
        <select name="category" required defaultValue="" className={field}>
          <option value="" disabled>Choose a topic</option>
          {SUPPORT_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text-primary">
        Subject
        <input name="subject" required minLength={3} maxLength={SUBJECT_MAX} autoComplete="off" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text-primary">
        Message
        <textarea name="body" required minLength={5} maxLength={BODY_MAX} rows={7} className={`${field} h-auto`} />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-text-secondary">
        <input type="checkbox" name="includePlatform" className="h-5 w-5" />
        Tell support I am using the website. Nothing else about my device or account is attached.
      </label>
      <ErrorLine id="support-error" error={state.error} />
      <button type="submit" disabled={pending} className={primary}>
        {pending ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}

export function ThreadForm({
  action,
  requestId,
  clientToken,
  label,
  submitLabel,
}: {
  action: Action;
  requestId: string;
  clientToken: string;
  label: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, { error: null });
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={requestId} />
      <input type="hidden" name="clientToken" value={clientToken} />
      <label className="flex flex-col gap-1 text-sm font-medium text-text-primary">
        {label}
        <textarea name="body" required maxLength={BODY_MAX} rows={4} className={`${field} h-auto`} />
      </label>
      <p className="text-xs text-text-muted">Please don’t include passwords, PINs or verification codes.</p>
      <ErrorLine id={`thread-error-${submitLabel}`} error={state.error} />
      <button type="submit" disabled={pending} className={primary}>
        {pending ? "Sending…" : submitLabel}
      </button>
    </form>
  );
}
