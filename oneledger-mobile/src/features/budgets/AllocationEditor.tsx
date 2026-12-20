import { useRef, useState } from "react";
import { View } from "react-native";

import { useMessages } from "@/i18n/messages";
import { amountText } from "@/features/bills/server-words";
import { Button, Text, TextField } from "@/components/ds";
import { HapticDial } from "@/components/motion/HapticDial";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { space } from "@/theme/tokens";
import { ALLOCATION_TYPES, allocationPercentages, editAllocationPlan, type AllocationFields, type AllocationSnapshot } from "./allocation-editor";

export function AllocationEditor({ userId, workspaceId, budgetId, onSaved }: {
  userId: string;
  workspaceId: string;
  budgetId: string;
  onSaved(): void;
}) {
  const { fullPrivacy } = usePrivacy();
  const m = useMessages();
  const words = m.planning.budgets;
  const [snapshot, setSnapshot] = useState<AllocationSnapshot | null>(null);
  const [fields, setFields] = useState<AllocationFields | null>(null);
  const [preview, setPreview] = useState<AllocationSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [mustReload, setMustReload] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const running = useRef(false);
  const scope = { userId, workspaceId, budgetId };
  const percentages = fields && allocationPercentages(fields);

  async function load() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const result = await editAllocationPlan(scope);
    running.current = false;
    setBusy(false);

    if (result.kind !== "snapshot") {
      setMessage(words.loadAllocationsFailed);
      return;
    }
    setSnapshot(result.value);
    setFields(Object.fromEntries(result.value.allocations.map((a) => [a.type, String(a.percentage)])) as AllocationFields);
    setPreview(null);
    setMustReload(false);
  }

  async function submit(save: boolean) {
    if (!snapshot || !percentages || running.current || mustReload || (save && !preview)) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const result = await editAllocationPlan(scope, { revision: snapshot.revision, percentages, save });
    running.current = false;
    setBusy(false);

    if (result.kind === "snapshot" && !save) {
      setPreview(result.value);
      return;
    }
    if (result.kind === "saved" && save) {
      setSnapshot(null);
      setFields(null);
      setPreview(null);
      setMessage(words.allocationsSaved);
      onSaved();
      return;
    }
    setPreview(null);
    if (result.kind === "stale" || result.kind === "denied" || save) {
      setMustReload(true);
      setMessage(result.kind === "stale"
        ? words.stale
        : result.kind === "denied"
          ? words.noAccess
          : words.saveUnconfirmedReload);
    } else {
      setMessage(words.previewFailed);
    }
  }

  return (
    <View style={{ gap: space[2] }}>
      {!fields ? <Button label={words.editAllocations} variant="secondary" loading={busy} onPress={load} /> : (
        <>
          {ALLOCATION_TYPES.map((type) => {
            const change = (value: string) => { setFields({ ...fields, [type]: value }); setPreview(null); setMessage(null); };
            return (
              <View key={type} style={{ gap: space[1] }}>
                <TextField label={words.percentField(words.allocations[type])} value={fields[type]} keyboardType="decimal-pad"
                  editable={!busy && !mustReload} maxLength={6} onChangeText={change} />
                {/* Whole percentages by hand; type for decimals. The total is still checked. */}
                <HapticDial label={words.share(words.allocations[type])} value={Number(fields[type].replace(",", "."))} format={(v) => words.percent(v)}
                  disabled={busy || mustReload} onChange={(v) => change(String(v))} />
              </View>
            );
          })}
          {!percentages ? <Text variant="caption">{words.totalHint}</Text> : null}
          {preview ? (
            <View style={{ gap: space[1] }}>
              <Text variant="bodyStrong">{words.newTargets}</Text>
              {preview.allocations.map((a) => (
                <Text key={a.type}>{words.allocations[a.type]} · {fullPrivacy ? m.planning.amountHidden : amountText(a.target_minor, preview.currency)}</Text>
              ))}
            </View>
          ) : null}
          {mustReload
            ? <Button label={words.loadLatest} variant="secondary" loading={busy} onPress={load} />
            : preview
              ? <Button label={words.saveAllocations} loading={busy} onPress={() => submit(true)} />
              : <Button label={words.previewTargets} disabled={!percentages} loading={busy} onPress={() => submit(false)} />}
          <Button label={m.common.cancel} variant="ghost" disabled={busy} onPress={() => { setFields(null); setSnapshot(null); setPreview(null); setMustReload(false); setMessage(null); }} />
        </>
      )}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </View>
  );
}
