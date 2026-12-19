import { useEffect, useRef, useState } from "react";

import { Button, Text } from "@/components/ds";
import { setLocale } from "@/i18n";
import type { Profile } from "@/features/profile/model";
import { useProfile } from "@/features/profile/ProfileProvider";
import { regionChoices, regionLabel, saveRegion, type Region, type RegionField } from "@/features/profile/region";
import { SAVED_MESSAGE_MS, SaveFooter } from "@/features/profile/SaveFooter";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";

const TITLE = "Regional preferences";
const SAVED = "Regional preferences saved.";
const FIELDS: readonly { id: RegionField; label: string; icon: "map-pin" | "dollar-sign" | "clock" | "message-circle"; footer: string }[] = [
  { id: "country", label: "Country", icon: "map-pin", footer: "Where you live. Changing it doesn't change your currency or time zone." },
  { id: "currency", label: "Main currency", icon: "dollar-sign", footer: "New budgets and goals on the website start in it. Amounts you've already recorded aren't converted." },
  { id: "timezone", label: "Time zone", icon: "clock", footer: "The time zone of your personal Space." },
  { id: "locale", label: "Language", icon: "message-circle", footer: "Sign-up and setup are in English and French; the rest of OneLedger follows in stages." },
];

export default function RegionalPreferences() {
  const state = useProfile();
  if (state?.profile) return <RegionEditor key={state.profile.id} profile={state.profile} refresh={state.refresh} />;
  return (
    <MenuScreen title={TITLE}>
      <Text accessibilityRole={state?.error ? "alert" : undefined}>{state?.error || "Loading your preferences…"}</Text>
      {state?.error ? <Button label="Try again" fullWidth onPress={() => void state.refresh()} /> : null}
    </MenuScreen>
  );
}

export function RegionEditor({ profile, refresh }: { profile: Profile; refresh(): Promise<void> }) {
  const [saved, setSaved] = useState<Region>({ country: profile.country, currency: profile.currency, timezone: profile.timezone, locale: profile.locale });
  const [draft, setDraft] = useState(saved);
  const [open, setOpen] = useState<RegionField | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const saving = useRef(false);
  const succeeded = message === SAVED;
  const changed = FIELDS.some((f) => draft[f.id] !== saved[f.id]);

  // Good news clears itself; an error stays until something changes.
  useEffect(() => {
    if (!succeeded) return;
    const timer = setTimeout(() => setMessage(null), SAVED_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [succeeded]);

  function pick(field: RegionField, value: string) {
    if (saving.current) return;
    setDraft({ ...draft, [field]: value });
    setOpen(null);
    setMessage(null);
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage(null);
    const result = await saveRegion(profile.id, draft, saved);
    if (result.ok) {
      setSaved(draft);
      // The new language applies at once, on this phone too.
      if (draft.locale !== saved.locale) setLocale(draft.locale);
      await refresh();
    }
    setMessage(result.ok ? SAVED : result.message);
    saving.current = false;
    setBusy(false);
  }

  return (
    <MenuScreen
      title={TITLE}
      footer={changed || busy || message ? <SaveFooter label="Save preferences" message={message} succeeded={succeeded} showSave={changed || busy} busy={busy} onSave={() => void save()} /> : undefined}
    >
      {FIELDS.map((field) => (
        <MenuGroup key={field.id} footer={field.footer}>
          <MenuRow
            icon={field.icon}
            label={field.label}
            value={regionLabel(field.id, draft[field.id])}
            valueBelow
            expanded={open === field.id}
            onPress={() => setOpen(open === field.id ? null : field.id)}
          />
          {open === field.id ? regionChoices(field.id, saved[field.id]).map((choice) => (
            <MenuRow key={choice.value} role="radio" label={choice.label} selected={draft[field.id] === choice.value} onPress={() => pick(field.id, choice.value)} />
          )) : null}
        </MenuGroup>
      ))}
    </MenuScreen>
  );
}
