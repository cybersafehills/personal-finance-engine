import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { type Currency } from "../../../../web/shared/financial";
import { useMessages } from "@/i18n/messages";
import { amountText } from "@/features/bills/server-words";
import { Button, Card, SegmentedControl, SelectField, Text, TextField } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { getNewId } from "@/offline/ids";
import { amountKeyboard, amountReading } from "@/lib/amount-input";
import { space } from "@/theme/tokens";
import { ALLOCATION_TYPES, allocationPercentages, editAllocationPlan, type AllocationFields, type AllocationSnapshot } from "./allocation-editor";
import { AllocationEditor } from "./AllocationEditor";
import {
  activateDraftBudget, clearPendingBudget, createDraftBudget, FREQUENCIES, loadDraftBudgets,
  parseBudgetInput, readPendingBudget, storePendingBudget, type BudgetInput, type DraftRow, type PendingDraft,
} from "./budget-lifecycle";
import type { BudgetScope } from "./budget-session";
import { periodLabel } from "./display";
import { ActionProblem, type Problem } from "../plan/ActionProblem";
import { isPlanLimitOutcome, planLimitText } from "../plan/limit-message";

const DEFAULT_INPUT: BudgetInput = {
  name: "", currency: "RWF", start: "", end: "", income: "", frequency: "monthly",
  allocation: { ESSENTIALS: "50", INVESTING: "15", EMERGENCY: "5", WANTS: "30" },
};

export function BudgetDrafts({ scope, onActivated }: { scope: BudgetScope; onActivated(): void }) {
  const { userId, workspaceId } = scope;
  const words = useMessages().planning.budgets;
  const load = useCallback(() => loadDraftBudgets({ userId, workspaceId }), [userId, workspaceId]);
  const drafts = useQuery(load, "budget-drafts");

  function refresh() {
    drafts.refresh();
    onActivated();
  }

  return (
    <View style={{ gap: space[2] }}>
      <DraftComposer scope={scope} onSaved={drafts.refresh} />
      {drafts.error ? (
        <View style={{ gap: space[1] }}>
          <Text>{words.draftsFailed}</Text>
          <Button label={words.retryDrafts} variant="ghost" onPress={drafts.refresh} />
        </View>
      ) : null}
      {drafts.data?.length ? <Text variant="heading">{words.drafts}</Text> : null}
      {drafts.data?.map((draft) => (
        <Card key={draft.id} style={{ gap: space[2] }}>
          <Text variant="bodyStrong">{draft.name}</Text>
          <Text variant="caption">{draft.currency} · {periodLabel(draft.period_start, draft.period_end)}</Text>
          <AllocationEditor {...scope} budgetId={draft.id} onSaved={drafts.refresh} />
          <ActivateDraft scope={scope} draft={draft} onRefresh={refresh} />
        </Card>
      ))}
    </View>
  );
}

function DraftComposer({ scope, onSaved }: { scope: BudgetScope; onSaved(): void }) {
  const m = useMessages();
  const words = m.planning.budgets;
  const { fullPrivacy } = usePrivacy();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(DEFAULT_INPUT);
  const [pending, setPending] = useState<PendingDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [full, setFull] = useState<Problem | null>(null);
  const running = useRef(false);
  const editable = !pending && !busy;

  function update<K extends keyof BudgetInput>(key: K, value: BudgetInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
  }

  async function openForm() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    setFull(null);
    try {
      setPending(await readPendingBudget(scope));
      setOpen(true);
    } catch {
      setMessage(words.pendingCheckFailed);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (running.current) return;
    setFull(null);
    let draft = pending;
    if (!draft) {
      const parsed = parseBudgetInput(input);
      if ("error" in parsed) {
        setMessage(parsed.error);
        return;
      }
      draft = { ...parsed.draft, id: getNewId() };
    }
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      if (!pending) {
        try {
          await storePendingBudget(scope, draft);
        } catch {
          setMessage(words.prepareFailed);
          return;
        }
        setPending(draft);
      }

      const result = await createDraftBudget(scope, draft);
      if (result === "unconfirmed") {
        setMessage(words.draftUnconfirmed);
        return;
      }
      if (result === "saved") onSaved();
      if (isPlanLimitOutcome(result)) setFull({ message: planLimitText(result.error), plan: true });
      try {
        await clearPendingBudget(scope);
      } catch {
        setMessage(result === "saved" ? words.draftSavedClear : words.clearPendingFailed);
        return;
      }
      setPending(null);
      // The form stays open with what was typed, ready for after an upgrade.
      if (isPlanLimitOutcome(result)) return;
      if (result === "denied") {
        setMessage(words.draftDenied);
        return;
      }
      setOpen(false);
      setInput(DEFAULT_INPUT);
      setMessage(words.draftSaved);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  if (!open) return (
    <View style={{ gap: space[1] }}>
      <Button label={words.create} onPress={openForm} loading={busy} />
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </View>
  );

  return (
    <Card style={{ gap: space[2] }}>
      {pending ? (
        <Text>{words.awaiting}</Text>
      ) : (
        <>
          <TextField label={words.name} value={input.name} maxLength={80} editable={editable} onChangeText={(value) => update("name", value)} />
          <TextField label={words.start} value={input.start} maxLength={10} editable={editable} onChangeText={(value) => update("start", value)} />
          <TextField label={words.end} value={input.end} maxLength={10} editable={editable} onChangeText={(value) => update("end", value)} />
          <Text variant="label">{m.planning.currency}</Text>
          <SegmentedControl label={m.planning.currency} value={input.currency} disabled={!editable}
            onChange={(currency) => { if (editable) setInput((current) => ({ ...current, currency, income: "" })); }}
            options={(["RWF", "USD", "EUR"] as Currency[]).map((c) => ({ value: c, label: c }))} />
          <TextField label={words.income(input.currency)} value={input.income} keyboardType={amountKeyboard(input.currency)}
            help={fullPrivacy ? undefined : amountReading(input.income, input.currency)}
            editable={editable} maxLength={19} secureTextEntry={fullPrivacy} onChangeText={(value) => update("income", value)} />
          <SelectField label={words.frequency} value={input.frequency} searchable={false} disabled={!editable}
            onChange={(frequency) => { if (editable && frequency) update("frequency", frequency as BudgetInput["frequency"]); }}
            options={(Object.keys(FREQUENCIES) as BudgetInput["frequency"][]).map((f) => ({ value: f, label: words.frequencies[f] }))} />
          <Text variant="label">{words.percentagesTitle}</Text>
          {ALLOCATION_TYPES.map((type) => (
            <TextField key={type} label={words.percentField(words.allocations[type])} value={input.allocation[type]}
              keyboardType="decimal-pad" maxLength={6} editable={editable}
              onChangeText={(value) => setInput((current) => ({ ...current, allocation: { ...current.allocation, [type]: value } }))} />
          ))}
        </>
      )}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      <ActionProblem problem={full} />
      <Button label={pending ? words.retryDraft : words.saveDraft} loading={busy} onPress={save} />
      <Button label={pending ? words.closeDraft : words.cancelDraft} variant="ghost" disabled={busy}
        onPress={() => { setOpen(false); setMessage(null); setFull(null); }} />
    </Card>
  );
}

function ActivateDraft({ scope, draft, onRefresh }: { scope: BudgetScope; draft: DraftRow; onRefresh(): void }) {
  const { amountsHidden } = usePrivacy();
  const m = useMessages();
  const words = m.planning.budgets;
  const [plan, setPlan] = useState<AllocationSnapshot | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [full, setFull] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function review() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const result = await editAllocationPlan({ ...scope, budgetId: draft.id });
    running.current = false;
    setBusy(false);
    if (result.kind !== "snapshot") {
      setMessage(words.draftLoadFailed);
      return;
    }
    const fields = Object.fromEntries(result.value.allocations.map((allocation) => [
      allocation.type, String(allocation.percentage),
    ])) as AllocationFields;
    if (!allocationPercentages(fields)) {
      setMessage(words.totalBeforeActivating);
      return;
    }
    setPlan(result.value);
  }

  async function activate() {
    if (!plan || running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    setFull(null);
    const result = await activateDraftBudget(scope, draft.id, plan.revision);
    running.current = false;
    setBusy(false);
    setPlan(null);
    if (isPlanLimitOutcome(result)) {
      setFull({ message: planLimitText(result.error), plan: true });
    } else if (result === "saved") {
      onRefresh();
    } else if (result === "stale") {
      setMessage(words.draftChanged);
    } else if (result === "conflict") {
      setMessage(words.activeExists);
    } else if (result === "denied") {
      setMessage(words.activateDenied);
    } else {
      setMessage(words.activateUnconfirmed);
      onRefresh();
    }
  }

  return (
    <View style={{ gap: space[1] }}>
      {plan ? (
        <>
          <Text variant="label">{words.activateQuestion}</Text>
          {plan.allocations.map((allocation) => (
            <Text key={allocation.type} variant="caption">
              {`${words.allocations[allocation.type]} · ${words.percent(allocation.percentage)} · ${amountsHidden ? m.planning.amountHidden : amountText(allocation.target_minor, plan.currency)}`}
            </Text>
          ))}
          <Button label={words.confirmActivation} loading={busy} onPress={activate} />
          <Button label={words.cancelActivation} variant="ghost" disabled={busy} onPress={() => setPlan(null)} />
        </>
      ) : <Button label={words.reviewActivate} variant="secondary" loading={busy} onPress={review} />}
      <ActionProblem problem={full} />
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </View>
  );
}
