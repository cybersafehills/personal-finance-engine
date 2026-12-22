import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Switch, View } from "react-native";

import {
  Button, Card, EmptyState, Screen, ScreenHeader, SegmentedControl, SelectField, SkeletonRows, Text, TextField,
} from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { listPayerAccounts, type PayerAccount } from "@/features/pay/accounts";
import { kigaliToday, scheduleText, shortDate } from "@/features/recurring/display";
import {
  HOW_OFTEN, REMIND_OPTIONS, howOftenFor, howOftenLabel, remindDays, remindLabel, remindValue, parseRecurringDraft, type HowOften, type RecurringDraft,
} from "@/features/recurring/form";
import {
  createRecurring, getRecurring, prefillFromTransaction, updateRecurring, type RecurringPayment, type TransactionPrefill,
} from "@/features/recurring/queries";
import { useMoreFlagsState } from "@/features/more/flags-cache";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { getLocale } from "@/i18n/store";
import { amountKeyboard, amountReading } from "@/lib/amount-input";
import { space } from "@/theme/tokens";
import { CURRENCY_SCALE, isCurrency } from "../../../../web/shared/financial";
import { addDays, isIsoDate, startingDueDate, upcomingDates } from "../../../../web/shared/recurrence";

type Loaded = {
  accounts: PayerAccount[];
  existing: RecurringPayment | null;
  prefill: TransactionPrefill | null;
  missing: boolean;
};

function minorToText(minor: number, currency: string): string {
  const scale = isCurrency(currency) ? CURRENCY_SCALE[currency] : 0;
  if (scale === 0) return String(minor);
  const s = String(minor).padStart(scale + 1, "0");
  // French writes the decimal mark as a comma ("12,50"), and reads it back the same way.
  return `${s.slice(0, -scale)}${getLocale() === "fr" ? "," : "."}${s.slice(-scale)}`;
}

// Add or edit a recurring payment. `id` edits one; `txn` prefills from a
// transaction ("Make this repeat"); neither starts empty.
export default function RecurringEdit() {
  const params = useLocalSearchParams<{ id?: string; txn?: string }>();
  const id = typeof params.id === "string" ? params.id : null;
  const txn = typeof params.txn === "string" ? params.txn : null;
  // Like the list: nothing is read or written until the server turns the feature on.
  const { flags, ready } = useMoreFlagsState();
  const on = flags?.recurring === true;
  const load = useCallback(async (): Promise<Loaded | null> => {
    if (!on) return null;
    const [accounts, existing, prefill] = await Promise.all([
      listPayerAccounts().catch(() => [] as PayerAccount[]),
      id ? getRecurring(id) : Promise.resolve(null),
      !id && txn ? prefillFromTransaction(txn) : Promise.resolve(null),
    ]);
    return { accounts, existing, prefill, missing: id !== null && existing === null };
  }, [id, txn, on]);
  const { data, loading, error, refresh } = useQuery(load);
  const w = useMessages().recurring;
  const title = id ? w.form.editTitle : w.form.addTitle;

  return (
    <Screen>
      <ScreenHeader title={title} />
      {ready && !on ? (
        <EmptyState title={w.unavailable} />
      ) : (loading && !data) || !on ? (
        <SkeletonRows count={5} label={w.loading} />
      ) : error && !data ? (
        <EmptyState title={w.form.loadFailed}
          action={<Button label={w.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data?.missing ? (
        <EmptyState title={w.form.gone} />
      ) : data ? (
        <RecurringForm key={`${id ?? ""}:${txn ?? ""}`} loaded={data} />
      ) : null}
    </Screen>
  );
}

function initialDraft({ accounts, existing, prefill }: Loaded, today: string): RecurringDraft {
  if (existing) {
    const preset = howOftenFor(existing.cadence, existing.intervalCount);
    return {
      name: existing.name, direction: existing.direction, amount: minorToText(existing.amountMinor, existing.currency),
      amountVaries: existing.amountVaries, currency: existing.currency, accountId: existing.accountId,
      howOften: preset ?? "month",
      custom: preset ? null : { cadence: existing.cadence, interval: existing.intervalCount },
      firstDate: existing.anchorDate, endsOn: existing.endsOn ?? "", remindDaysBefore: existing.reminderDaysBefore,
      note: existing.note ?? "",
    };
  }
  const account = (prefill?.accountId ? accounts.find((a) => a.id === prefill.accountId) : null) ?? accounts[0] ?? null;
  return {
    name: prefill?.name ?? "",
    direction: prefill?.direction ?? "out",
    amount: prefill ? minorToText(prefill.amountMinor, prefill.currency) : "",
    amountVaries: false,
    currency: prefill?.currency ?? account?.currency ?? "RWF",
    accountId: account?.id ?? null,
    howOften: "month",
    custom: null,
    // From a transaction: the schedule is anchored on the day it was paid, so the
    // next one falls on the same day of the month.
    firstDate: prefill?.date ?? today,
    endsOn: "",
    remindDaysBefore: 1,
    note: "",
  };
}

function RecurringForm({ loaded }: { loaded: Loaded }) {
  const { session } = useSession();
  const w = useMessages().recurring;
  const f = w.form;
  const today = kigaliToday();
  const [draft, setDraft] = useState<RecurringDraft>(() => initialDraft(loaded, today));
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false); // a fast double tap adds one payment
  // Held after a successful insert so a retry of a later step can never add a second one.
  const [savedId, setSavedId] = useState<string | null>(null);
  const { existing, prefill, accounts } = loaded;
  const set = <K extends keyof RecurringDraft>(k: K, v: RecurringDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const preset = HOW_OFTEN.find((h) => h.value === draft.howOften);
  const cadence = draft.custom?.cadence ?? preset?.cadence;
  const interval = draft.custom?.interval ?? preset?.interval;
  const preview = cadence && interval && isIsoDate(draft.firstDate) ? (() => {
    const schedule = { anchorDate: draft.firstDate, cadence, intervalCount: interval };
    return { label: scheduleText(schedule), next: upcomingDates(schedule, startingDueDate(schedule, today, !existing && prefill ? addDays(prefill.date, 1) : null), 3) };
  })() : null;

  async function save() {
    if (inFlight.current) return;
    setProblem(null);
    // Made from a transaction: that one is already paid, so the first reminder is the next date after it.
    const parsed = parseRecurringDraft(draft, today, !existing && prefill ? addDays(prefill.date, 1) : null, existing !== null);
    if ("error" in parsed) { setProblem(parsed.error); return; }
    if (!session) { setProblem(f.signInAgain); return; }
    inFlight.current = true;
    setSaving(true);
    try {
      if (existing) {
        await updateRecurring(existing, parsed.values, today);
      } else if (!savedId) {
        setSavedId(await createRecurring(parsed.values, session.user.id, prefill));
      }
      if (router.canGoBack()) router.back(); else router.replace("/recurring");
    } catch (e) {
      // Only a failure frees the button: once saved the screen is closing, and a late second tap must not save again.
      setProblem(e instanceof Error ? e.message : f.saveFailed);
      inFlight.current = false;
      setSaving(false);
    }
  }

  const walletOptions = accounts.map((a) => ({ value: a.id, label: a.name, hint: a.currency }));

  return (
    <View style={{ gap: space[4] }}>
      {prefill ? (
        <Text variant="label" color="textSecondary">{f.filledIn}</Text>
      ) : null}
      <SegmentedControl
        label={f.direction}
        value={draft.direction}
        onChange={(v) => set("direction", v)}
        options={[{ value: "out", label: f.moneyOut }, { value: "in", label: f.moneyIn }]}
      />
      <TextField label={f.name} value={draft.name} onChangeText={(v) => set("name", v)} maxLength={80}
        placeholder={draft.direction === "in" ? f.namePlaceholderIn : f.namePlaceholderOut} />
      {walletOptions.length > 0 ? (
        <SelectField
          label={f.wallet}
          options={walletOptions}
          value={draft.accountId}
          allLabel={f.noWallet}
          onChange={(v) => {
            const account = accounts.find((a) => a.id === v);
            setDraft((d) => ({ ...d, accountId: v, currency: account?.currency ?? d.currency }));
          }}
        />
      ) : null}
      <TextField label={f.amount(draft.currency)} value={draft.amount} onChangeText={(v) => set("amount", v)}
        keyboardType={amountKeyboard(draft.currency)} placeholder={f.amountPlaceholder}
        help={isCurrency(draft.currency) ? amountReading(draft.amount, draft.currency) : undefined} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
        <Text variant="body" style={{ flex: 1 }}>{f.varies}</Text>
        <Switch value={draft.amountVaries} onValueChange={(v) => set("amountVaries", v)}
          accessibilityLabel={f.varies} />
      </View>
      <SelectField
        label={f.howOften}
        options={[
          ...HOW_OFTEN.map((h) => ({ value: h.value, label: howOftenLabel(h.value) })),
          ...(draft.custom ? [{ value: "custom", label: w.schedule.custom(draft.custom.interval, draft.custom.cadence) }] : []),
        ]}
        value={draft.custom ? "custom" : draft.howOften}
        onChange={(v) => { if (v && v !== "custom") setDraft((d) => ({ ...d, howOften: v as HowOften, custom: null })); }}
      />
      <TextField label={existing ? f.countedFrom : f.firstDate} value={draft.firstDate}
        onChangeText={(v) => set("firstDate", v.trim())} placeholder={today} autoCapitalize="none"
        help={f.monthEndHelp} />
      <TextField label={f.endsOn} value={draft.endsOn} onChangeText={(v) => set("endsOn", v.trim())}
        placeholder={f.endsOnPlaceholder} autoCapitalize="none" />
      <SelectField
        label={f.remindMe}
        options={REMIND_OPTIONS.map((o) => ({ value: o, label: remindLabel(o) }))}
        value={remindValue(draft.remindDaysBefore)}
        onChange={(v) => { if (v !== null) set("remindDaysBefore", remindDays(v)); }}
      />
      <TextField label={f.note} value={draft.note} onChangeText={(v) => set("note", v)} maxLength={500} multiline />

      {preview ? (
        <Card style={{ gap: 2 }}>
          <Text variant="bodyStrong">{preview.label}</Text>
          <Text variant="label" color="textSecondary">{f.next(preview.next.map((d) => shortDate(d, today)).join(", "))}</Text>
        </Card>
      ) : null}
      {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
      <Button label={existing ? f.saveChanges : f.save} fullWidth loading={saving} disabled={saving} onPress={save} />
    </View>
  );
}
