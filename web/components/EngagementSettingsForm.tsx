"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  updateEngagementSettings,
  type EngagementSettingsPatch,
} from "../app/settings/notifications/actions";
import {
  PUSH_PRIVACY_OPTIONS,
  type EngagementSettings,
  type PushPrivacy,
} from "../lib/notification-engagement";

/**
 * Tips, Fold, phone-alert privacy and quiet hours. These are yours alone
 * (not per Space). Security alerts and payment updates are never affected
 * by these switches.
 */
export function EngagementSettingsForm({ initial }: { initial: EngagementSettings }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [s, setS] = useState(initial);
  const [start, setStart] = useState(initial.quietStart);
  const [end, setEnd] = useState(initial.quietEnd);
  const privacyName = useId();

  function save(patch: EngagementSettingsPatch, optimistic: Partial<EngagementSettings>) {
    setError(null);
    const before = s;
    setS({ ...s, ...optimistic });
    startTransition(async () => {
      const result = await updateEngagementSettings(patch);
      if (!result.ok) {
        setS(before);
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  const toggle = (
    label: string,
    hint: string,
    checked: boolean,
    onChange: (next: boolean) => void,
    disabled = false,
  ) => (
    <label className="flex items-start justify-between gap-4 py-3">
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-text-primary">{label}</span>
        <span className="text-xs text-text-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 shrink-0 disabled:opacity-50"
        checked={checked}
        disabled={isPending || disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );

  return (
    <section aria-label="Tips, Fold and quiet hours" className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-text-primary">
        Tips, Fold &amp; quiet hours
      </h2>
      <div className="divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface px-4">
        {toggle(
          "Tips and reminders in your inbox",
          "Occasional, optional notes to help you get more from OneLedger. At most three a week. Security alerts and payment updates are separate and always on.",
          s.engagementEnabled,
          (next) =>
            save(
              { engagementEnabled: next },
              next ? { engagementEnabled: true } : { engagementEnabled: false, engagementPushEnabled: false },
            ),
        )}
        {toggle(
          "Also send them to my phone",
          "Off unless you turn it on. Needs phone alerts to be enabled in the app.",
          s.engagementPushEnabled,
          (next) => save({ engagementPushEnabled: next }, { engagementPushEnabled: next }),
          !s.engagementEnabled,
        )}
        {toggle(
          "Messages from Fold",
          "Fold is OneLedger's friendly guide. Turn this off and those notes are skipped. Fold never appears in security or payment notices.",
          s.foldEnabled,
          (next) => save({ foldEnabled: next }, { foldEnabled: next }),
        )}
        <fieldset className="py-3">
          <legend className="text-sm font-medium text-text-primary">
            What phone alerts show on the lock screen
          </legend>
          <div className="mt-2 flex flex-col gap-2">
            {PUSH_PRIVACY_OPTIONS.map((o) => (
              <label key={o.value} className="flex items-start gap-3">
                <input
                  type="radio"
                  name={privacyName}
                  className="mt-1 h-4 w-4 shrink-0"
                  checked={s.pushPrivacy === o.value}
                  disabled={isPending}
                  onChange={() =>
                    save({ pushPrivacy: o.value }, { pushPrivacy: o.value as PushPrivacy })
                  }
                />
                <span className="flex flex-col">
                  <span className="text-sm text-text-primary">{o.label}</span>
                  <span className="text-xs text-text-muted">{o.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {toggle(
          "Quiet hours",
          `Optional alerts wait until the quiet period ends (${s.timezone}). Security alerts and payment updates still arrive.`,
          s.quietHoursEnabled,
          (next) => save({ quietHoursEnabled: next }, { quietHoursEnabled: next }),
        )}
        {s.quietHoursEnabled && (
          <div className="flex flex-wrap items-end gap-3 py-3">
            <label className="flex flex-col gap-1 text-xs text-text-muted">
              From
              <input
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-sm text-text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-text-muted">
              Until
              <input
                type="time"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-sm text-text-primary"
              />
            </label>
            <button
              type="button"
              disabled={isPending || (start === s.quietStart && end === s.quietEnd)}
              onClick={() =>
                save(
                  { quietStart: start, quietEnd: end },
                  { quietStart: start, quietEnd: end },
                )
              }
              className="rounded-md border border-border-subtle px-3 py-1.5 text-sm text-text-primary disabled:opacity-50"
            >
              Save times
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-attention">{error}</p>
      )}
    </section>
  );
}
