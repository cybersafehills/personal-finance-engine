import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { Button, Text } from "@/components/ds";
import { setLocale } from "@/i18n";
import type { Profile } from "@/features/profile/model";
import { useProfile } from "@/features/profile/ProfileProvider";
import { regionChoices, regionLabel, saveRegion, type Region, type RegionField } from "@/features/profile/region";
import { SAVED_MESSAGE_MS, SaveFooter } from "@/features/profile/SaveFooter";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { useMessages } from "@/i18n/messages";

// Labels and footers come from the catalog (account.region.fields), by id.
const FIELDS: readonly { id: RegionField; icon: "map-pin" | "dollar-sign" | "clock" | "message-circle" }[] = [
  { id: "country", icon: "map-pin" },
  { id: "currency", icon: "dollar-sign" },
  { id: "timezone", icon: "clock" },
  { id: "locale", icon: "message-circle" },
];

export default function RegionalPreferences() {
  const state = useProfile();
  const t = useMessages().account.region;
  if (state?.profile) return <RegionEditor key={state.profile.id} profile={state.profile} refresh={state.refresh} />;
  return (
    <MenuScreen title={t.title} anchor="Regional preferences">
      <Text accessibilityRole={state?.error ? "alert" : undefined}>{state?.error || t.loading}</Text>
      {state?.error ? <Button label={t.tryAgain} fullWidth onPress={() => void state.refresh()} /> : null}
    </MenuScreen>
  );
}

export function RegionEditor({ profile, refresh }: { profile: Profile; refresh(): Promise<void> }) {
  const [saved, setSaved] = useState<Region>({ country: profile.country, currency: profile.currency, timezone: profile.timezone, locale: profile.locale });
  const [draft, setDraft] = useState(saved);
  // Settings' Language row arrives asking for the language list to be open.
  const params = useLocalSearchParams<{ open?: string }>();
  const [open, setOpen] = useState<RegionField | null>(() => FIELDS.find((f) => f.id === params.open)?.id ?? null);
  const [busy, setBusy] = useState(false);
  const t = useMessages().account.region;
  // A success is kept as a flag, so its sentence follows a language just chosen.
  const [outcome, setMessage] = useState<{ ok: true } | { ok: false; message: string } | null>(null);
  const saving = useRef(false);
  const succeeded = outcome?.ok === true;
  const message = outcome ? (outcome.ok ? t.saved : outcome.message) : null;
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
    setMessage(result.ok ? { ok: true } : { ok: false, message: result.message });
    saving.current = false;
    setBusy(false);
  }

  return (
    <MenuScreen
      title={t.title}
      anchor="Regional preferences"
      footer={changed || busy || message ? <SaveFooter label={t.save} message={message} succeeded={succeeded} showSave={changed || busy} busy={busy} onSave={() => void save()} /> : undefined}
    >
      {FIELDS.map((field) => (
        <MenuGroup key={field.id} footer={t.fields[field.id].footer}>
          <MenuRow
            icon={field.icon}
            label={t.fields[field.id].label}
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
