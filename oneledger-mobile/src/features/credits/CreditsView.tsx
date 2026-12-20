import { useCallback, type ReactNode } from "react";
import { View } from "react-native";

import { fetchCreditSummary } from "@/api/mobile-api";
import { Button, Card, EmptyState, Text } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n";

import { activityLabel, plural, signedAmount, type CreditSummary } from "./summary";
import { WelcomeCredits } from "./WelcomeCredits";
import { hasWelcome, longDate as formatDate, noteName, originName, serviceName } from "./words";

// OneLedger Credits for the signed-in person: balance, purchased (never expire) apart from rewards
// (which may expire), what each service costs, and the ledger. Read-only; the server is the only
// authority on balances. Reached from More only when the server says credits are on.
// `buy` is the optional "Buy credits" section (iOS, shown only when packs are on sale).

export function CreditsView({ buy }: { buy?: (onBought: () => void) => ReactNode }) {
  const load = useCallback(() => fetchCreditSummary(), []);
  const q = useQuery(load);
  const m = useMessages().paid;

  if (q.loading && !q.data) return <Text variant="caption" color="textMuted">{m.common.loading}</Text>;
  if (q.data && !q.data.ok) {
    return (
      <EmptyState
        title={q.data.message}
        action={q.data.reason === "unavailable" ? undefined : <Button label={m.common.tryAgain} variant="secondary" onPress={q.refresh} />}
      />
    );
  }
  if (!q.data) return <EmptyState title={q.error ?? m.credits.cantShow} action={<Button label={m.common.tryAgain} variant="secondary" onPress={q.refresh} />} />;
  return <Summary summary={q.data.summary} buy={buy?.(q.refresh)} onClaimed={q.refresh} />;
}

function Summary({ summary: s, buy, onClaimed }: { summary: CreditSummary; buy: ReactNode; onClaimed: () => void }) {
  // Read for the redraw on a language change; the helpers below read the same catalog.
  const w = useMessages().paid.credits;
  return (
    <>
      <Card style={{ gap: 6, padding: 16 }}>
        <Text variant="caption" color="textSecondary">{w.available}</Text>
        <Text variant="heading" testID="credits-balance">{plural(s.balance)}</Text>
        {!s.enabled ? <Text variant="caption" color="textMuted">{w.notInUse}</Text> : null}
      </Card>

      <Card style={{ gap: 8, padding: 16 }}>
        <Text variant="bodyStrong">{w.whereFrom}</Text>
        <Row label={w.purchasedRow} value={String(s.purchased)} testID="credits-purchased" />
        {s.byOrigin.map((o) => <Row key={o.origin} label={originName(o.origin)} value={String(o.credits)} />)}
        {s.expiring.length === 0 ? (
          <Text variant="caption" color="textMuted">{w.noneExpiring}</Text>
        ) : (
          s.expiring.map((e) => (
            <Text key={`${e.origin}:${e.expiresAt}`} variant="caption" color="textMuted">
              {w.expiresOn(plural(e.credits), originName(e.origin).toLowerCase(), formatDate(e.expiresAt))}
            </Text>
          ))
        )}
        <Text variant="caption" color="textMuted">{w.rewardsFirst}</Text>
      </Card>

      {s.enabled && !hasWelcome(s.activity.map((a) => a.note)) ? <WelcomeCredits onClaimed={onClaimed} /> : null}

      {buy}

      <Card style={{ gap: 8, padding: 16 }}>
        <Text variant="bodyStrong">{w.whatFor}</Text>
        {s.services.map((svc) => (
          <Row key={svc.service} label={serviceName(svc.service, svc.label)} value={svc.enabled && svc.creditCost !== null ? plural(svc.creditCost) : w.notOffered} />
        ))}
        <Text variant="caption" color="textMuted">
          {w.chargedOnDelivery}
        </Text>
      </Card>

      <Text variant="bodyStrong">{w.activity}</Text>
      {s.activity.length === 0 ? (
        <EmptyState title={w.nothingYet} description={w.nothingYetHelp} />
      ) : (
        <Card style={{ gap: 10, padding: 16 }}>
          {s.activity.map((a) => (
            <View key={a.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }} testID={`credit-activity-${a.id}`}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{activityLabel(a, s.services)}</Text>
                <Text variant="caption" color="textMuted">{formatDate(a.createdAt)}{a.note ? ` · ${noteName(a.note)}` : ""}</Text>
              </View>
              <Text variant="label">{signedAmount(a.amount)}</Text>
            </View>
          ))}
        </Card>
      )}

      <Text variant="caption" color="textMuted">
        {w.notMoney}
      </Text>
    </>
  );
}

function Row({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }} testID={testID}>
      <Text variant="label" color="textSecondary">{label}</Text>
      <Text variant="label">{value}</Text>
    </View>
  );
}
