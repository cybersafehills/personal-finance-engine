import { useMessages } from "@/i18n/messages";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { fetchPeople } from "@/api/mobile-api";
import { Button, Card, Text } from "@/components/ds";
import { renamePerson } from "@/features/people/actions";
import type { PersonKind } from "@/features/people/types";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { formatMoney } from "@/lib/money";
import { space } from "@/theme/tokens";

import { topIncomeSources } from "./own-account";

/**
 * "Is this you?" for the biggest senders behind your usual income. One tap on
 * "This is me" removes that name from income, spending, budgets and the forecast
 * (Undo puts it back). Renders nothing where People is off or has nobody to ask
 * about. `onChanged` reloads the forecast so the new figures show straight away.
 */
export function OwnAccountPrompt({ onChanged }: { onChanged: () => void }) {
  const { amountsHidden } = usePrivacy();
  const load = useCallback(() => fetchPeople({ limit: 100 }), []);
  const { data, refresh } = useQuery(load);
  const [marked, setMarked] = useState<ReadonlyMap<string, PersonKind>>(new Map()); // id -> kind to restore
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const messages = useMessages();
  const t = messages.insights.own;

  if (!data?.ok) return null;
  // Keep a just-marked row visible so it can be undone, even though the server now calls it "self".
  const sources = topIncomeSources(data.people);
  const shown = [...new Map([...sources.map((s) => [s.id, s] as const), ...data.people
    .filter((p) => marked.has(p.id))
    .map((p) => [p.id, { id: p.id, name: p.displayName, kind: p.kind, received: p.currencies.find((c) => c.currency === "RWF")?.receivedMinor ?? 0n, txnCount: p.txnCount }] as const)]).values()];
  if (shown.length === 0) return null;

  async function set(id: string, name: string, kind: PersonKind) {
    setBusy(id);
    setError(null);
    const result = await renamePerson(id, name, kind);
    setBusy(null);
    if (!result.ok) { setError(result.message); return; }
    setMarked((prev) => {
      const next = new Map(prev);
      if (kind === "self") next.set(id, shown.find((s) => s.id === id)?.kind ?? "person");
      else next.delete(id);
      return next;
    });
    refresh();
    onChanged();
  }

  return (
    <Card style={{ gap: space[2] }} accessibilityLabel={t.title}>
      <Text variant="bodyStrong">{t.title}</Text>
      <Text variant="caption" color="textSecondary">
        {t.body}
      </Text>
      <Text variant="caption" color="textMuted">{t.explanation}</Text>
      {error ? <Text color="attention" accessibilityLiveRegion="polite">{error}</Text> : null}
      {shown.map((s) => {
        const done = marked.has(s.id);
        return (
          <View key={s.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
            <View style={{ flexShrink: 1 }}>
              <Text variant="bodyStrong">{s.name}</Text>
              <Text variant="caption" color="textMuted">
                {`${messages.insights.overview.transactions(s.txnCount)}${amountsHidden ? "" : t.received(formatMoney(s.received, "RWF"))}`}
              </Text>
            </View>
            {done ? (
              <Button label={t.undo} variant="ghost" size="sm" disabled={busy === s.id} accessibilityLabel={t.undoA11y(s.name)}
                onPress={() => void set(s.id, s.name, marked.get(s.id) ?? "person")} />
            ) : (
              <Button label={t.thisIsMe} variant="secondary" size="sm" disabled={busy !== null} accessibilityLabel={t.thisIsMeA11y(s.name)}
                onPress={() => void set(s.id, s.name, "self")} />
            )}
          </View>
        );
      })}
    </Card>
  );
}
