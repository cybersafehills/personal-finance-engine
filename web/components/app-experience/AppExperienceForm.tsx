"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";

import {
  APP_EXPERIENCE_COPY as COPY,
  APP_EXPERIENCES,
  type AppExperience,
} from "../../shared/app-experience";
import { clearDeviceExperience, saveAppExperience } from "../../app/settings/appearance/experience-actions";

type Scope = "account" | "device";

/**
 * Settings → Appearance → App Experience on the web. A native radio group
 * (keyboard and screen-reader friendly by construction), a schematic preview of
 * each start screen, an "only on this browser" option, and a saved
 * confirmation with Undo. Nothing is saved until a radio is chosen.
 */
export function AppExperienceForm({
  selected: initialSelected,
  scope: initialScope,
  fallbackReason,
}: {
  selected: AppExperience;
  scope: Scope;
  fallbackReason: keyof typeof COPY.fallback | null;
}) {
  const [selected, setSelected] = useState(initialSelected);
  const [scope, setScope] = useState<Scope>(initialScope);
  const [saved, setSaved] = useState<{ value: AppExperience; previous: AppExperience } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const name = useId();

  function save(next: AppExperience, nextScope: Scope = scope, previous: AppExperience = selected, undo = false) {
    setError(null);
    setSelected(next);
    start(async () => {
      const result = await saveAppExperience(next, nextScope);
      if (!result.ok) {
        setSelected(previous);
        setError(result.error);
        return;
      }
      setSaved(undo ? null : { value: next, previous });
    });
  }

  function changeScope(next: Scope) {
    setScope(next);
    setSaved(null);
    if (next === "account") start(async () => void (await clearDeviceExperience()));
    else save(selected, "device", selected, true);
  }

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2" disabled={pending}>
        <legend className="mb-2 text-sm text-text-muted">{COPY.settingIntro}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {APP_EXPERIENCES.map((id) => {
            const option = COPY.options[id];
            const checked = selected === id;
            return (
              <label
                key={id}
                className={`flex cursor-pointer flex-col gap-3 rounded-card border bg-surface p-4 focus-within:ring-2 focus-within:ring-accent ${
                  checked ? "border-accent" : "border-border-subtle"
                }`}
              >
                <Preview id={id} />
                <span className="flex items-start gap-3">
                  <input
                    type="radio"
                    name={name}
                    value={id}
                    checked={checked}
                    onChange={() => save(id)}
                    className="mt-1 h-5 w-5 accent-[var(--color-accent)]"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-text-primary">
                      {option.label}
                      {checked ? <span className="ml-2 text-xs font-medium text-accent">Selected</span> : null}
                    </span>
                    <span className="text-sm text-text-muted">{option.description}</span>
                    <span className="text-xs text-text-muted">{option.opensOn}</span>
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <p className="text-xs text-text-muted">{COPY.noChange}</p>

      <fieldset className="flex flex-col gap-2" disabled={pending}>
        <legend className="text-sm font-medium text-text-primary">Apply this choice to</legend>
        {(["account", "device"] as const).map((s) => (
          <label key={s} className="flex min-h-11 items-center gap-3 text-sm text-text-primary">
            <input
              type="radio"
              name={`${name}-scope`}
              checked={scope === s}
              onChange={() => changeScope(s)}
              className="h-5 w-5 accent-[var(--color-accent)]"
            />
            {s === "account" ? "All my devices" : "Only this browser"}
          </label>
        ))}
      </fieldset>

      <div aria-live="polite" role="status">
        {saved ? (
          <div className="flex flex-wrap items-center gap-3 rounded-card border border-border-subtle bg-surface p-4 text-sm">
            <span className="text-text-primary">
              Saved. OneLedger will open on {saved.value === "express" ? "Pay" : "Home"}
              {scope === "device" ? " in this browser" : " on all your devices"} next time.
            </span>
            <Link href={saved.value === "express" ? "/pay" : "/"} className="font-medium text-accent underline">
              {saved.value === "express" ? "Open Pay now" : "Open Home now"}
            </Link>
            <button type="button" className="min-h-11 font-medium text-accent underline" onClick={() => save(saved.previous, scope, saved.value, true)}>
              Undo
            </button>
          </div>
        ) : null}
        {fallbackReason && !saved ? <p className="text-sm text-text-muted">{COPY.fallback[fallbackReason]}</p> : null}
      </div>
      {error ? <p role="alert" className="text-sm text-attention">{error}</p> : null}
    </div>
  );
}

/** A schematic of each start screen, from the app's own colour tokens. Decorative. */
function Preview({ id }: { id: AppExperience }) {
  const bar = (w: string, h = "h-2", tone = "bg-border-subtle") => <span className={`block ${w} ${h} rounded ${tone}`} />;
  return (
    <span aria-hidden="true" className="flex aspect-[4/3] w-full flex-col gap-1.5 rounded-lg border border-border-subtle bg-background p-3">
      {id === "classic" ? (
        <>
          {bar("w-1/2")}
          {bar("w-full", "h-8", "bg-accent")}
          {bar("w-full", "h-4")}
          {bar("w-4/5")}
          {bar("w-3/4")}
        </>
      ) : (
        <>
          {bar("w-1/3")}
          <span className="grid grid-cols-2 gap-1.5">
            {bar("w-full", "h-5", "bg-accent")}
            {bar("w-full", "h-5")}
            {bar("w-full", "h-5")}
            {bar("w-full", "h-5")}
          </span>
          {bar("w-full", "h-3", "bg-attention")}
          {bar("w-4/5")}
        </>
      )}
    </span>
  );
}
