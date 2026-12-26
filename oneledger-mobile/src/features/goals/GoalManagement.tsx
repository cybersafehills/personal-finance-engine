import { useRef, useState } from "react";
import { View } from "react-native";

import { Button, Card, Text, TextField } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { getNewId } from "@/offline/ids";
import { useMessages } from "@/i18n/messages";
import { amountKeyboard, amountReading, amountRefusal } from "@/lib/amount-input";
import { space } from "@/theme/tokens";
import { contributionMinor } from "./contributions";
import { goalTypeLabel } from "./display";
import { ActionProblem, type Problem } from "../plan/ActionProblem";
import { isPlanLimitOutcome, planLimitText } from "../plan/limit-message";
import { archiveManagedGoal, createManagedGoal, removeGoalContribution, type GoalScope, type NewGoal } from "./management";
import type { Currency, GoalType } from "./types";

const TYPES: GoalType[] = ["general_savings", "emergency_fund", "planned_purchase", "investing", "debt"];
const CURRENCIES: Currency[] = ["RWF", "USD", "EUR"];

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function NewGoalControl({ scope, onSaved }: { scope: GoalScope; onSaved(): void }) {
  const m = useMessages();
  const words = m.planning.goals;
  const { fullPrivacy } = usePrivacy();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState<Currency>("RWF");
  const [type, setType] = useState<GoalType>("general_savings");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [full, setFull] = useState<Problem | null>(null);
  const running = useRef(false);
  const draft = useRef<NewGoal | null>(null);
  const editable = !busy && !uncertain;

  async function submit() {
    if (running.current) return;
    let next = draft.current;
    if (!next) {
      const targetMinor = contributionMinor(amount, currency);
      if (!name.trim()) { setMessage(words.nameRequired); return; }
      if (targetMinor === null) { setMessage(amountRefusal(amount, currency, words.targetInvalid(currency))); return; }
      if (date && !isDate(date)) { setMessage(words.targetDateInvalid); return; }
      next = {
        id: getNewId(), name: name.trim(), description: description.trim() || null,
        currency, type, targetMinor, targetDate: date || null,
      };
      draft.current = next;
    }
    running.current = true;
    setBusy(true);
    setMessage(null);
    setFull(null);
    const result = await createManagedGoal(scope, next);
    running.current = false;
    setBusy(false);
    if (isPlanLimitOutcome(result)) {
      if (!uncertain) draft.current = null;
      setFull({ message: planLimitText(result.error), plan: true });
      return;
    }
    if (result === "unconfirmed") {
      setUncertain(true);
      setMessage(words.createUnconfirmed);
      return;
    }
    if (result === "denied") {
      if (!uncertain) draft.current = null;
      setMessage(words.createDenied);
      return;
    }

    draft.current = null;
    setUncertain(false);
    setOpen(false);
    setName("");
    setDescription("");
    setAmount("");
    setDate("");
    setMessage(words.created);
    onSaved();
  }

  function close() {
    draft.current = null;
    setUncertain(false);
    setOpen(false);
    setMessage(null);
    setFull(null);
    if (uncertain) {
      setName("");
      setDescription("");
      setAmount("");
      setDate("");
      onSaved();
    }
  }

  if (!open) return (
    <View style={{ gap: space[2] }}>
      <Button label={words.create} variant="accent" onPress={() => { setOpen(true); setMessage(null); }} />
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </View>
  );

  return (
    <Card style={{ gap: space[2] }}>
      <TextField label={words.name} value={name} onChangeText={setName} editable={editable} maxLength={80} />
      <TextField label={words.description} value={description} onChangeText={setDescription} editable={editable} maxLength={500} />
      <Text variant="label">{words.type}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {TYPES.map((item) => <Button key={item} label={goalTypeLabel(item)} variant={item === type ? "primary" : "ghost"}
          accessibilityState={{ selected: item === type }} disabled={!editable} onPress={() => setType(item)} />)}
      </View>
      <Text variant="label">{m.planning.currency}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {CURRENCIES.map((item) => <Button key={item} label={item} variant={item === currency ? "primary" : "ghost"}
          accessibilityState={{ selected: item === currency }} disabled={!editable} onPress={() => { setCurrency(item); setAmount(""); }} />)}
      </View>
      <TextField label={words.targetAmount(currency)} value={amount} onChangeText={setAmount} editable={editable}
        maxLength={19} keyboardType={amountKeyboard(currency)} secureTextEntry={fullPrivacy}
        help={fullPrivacy ? undefined : amountReading(amount, currency)} />
      <TextField label={words.targetDate} value={date} onChangeText={setDate} editable={editable} maxLength={10} />
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      <ActionProblem problem={full} />
      <Button label={uncertain ? words.retryCreation : words.saveGoal} loading={busy} onPress={submit} />
      <Button label={uncertain ? words.review : m.common.cancel} variant="ghost" disabled={busy} onPress={close} />
    </Card>
  );
}

export function ArchiveGoalControl({ scope, goalId, onSaved }: { scope: GoalScope; goalId: string; onSaved(): void }) {
  const words = useMessages().planning.goals;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const running = useRef(false);

  async function archive() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const result = await archiveManagedGoal(scope, goalId);
    running.current = false;
    setBusy(false);
    if (result === "saved") {
      setConfirm(false);
      onSaved();
    } else {
      setMessage(words.archiveFailed);
    }
  }

  if (!confirm) return <Button label={words.archive} variant="ghost" onPress={() => setConfirm(true)} />;
  return (
    <View style={{ gap: space[2] }}>
      <Text>{words.archiveQuestion}</Text>
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      <Button label={words.confirmArchive} loading={busy} onPress={archive} />
      <Button label={words.cancelArchive} variant="ghost" disabled={busy}
        onPress={() => { setConfirm(false); setMessage(null); }} />
    </View>
  );
}


export function RemoveContributionControl({ scope, goalId, entryId, dateLabel, onRefresh }: {
  scope: GoalScope;
  goalId: string;
  entryId: string;
  dateLabel: string;
  onRefresh(): void;
}) {
  const words = useMessages().planning.goals;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const running = useRef(false);

  async function remove() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const result = await removeGoalContribution(scope, goalId, entryId);
    running.current = false;
    setBusy(false);

    if (result === "saved") {
      setConfirm(false);
    } else {
      setMessage(result === "denied"
        ? words.removeDenied
        : words.removeUnconfirmed);
    }
    onRefresh();
  }

  if (!confirm) return <Button label={words.remove} accessibilityLabel={words.removeFrom(dateLabel)}
    variant="ghost" size="sm" onPress={() => setConfirm(true)} />;
  return (
    <View style={{ gap: space[2] }}>
      <Text>{words.removeQuestion}</Text>
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      <Button label={words.confirmRemoval} loading={busy} onPress={remove} />
      <Button label={words.cancelRemoval} variant="ghost" disabled={busy}
        onPress={() => { setConfirm(false); setMessage(null); }} />
    </View>
  );
}
