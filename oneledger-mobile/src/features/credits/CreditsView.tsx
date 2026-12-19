import { useCallback, type ReactNode } from "react";
import { View } from "react-native";

import { fetchCreditSummary } from "@/api/mobile-api";
import { Button, Card, EmptyState, Text } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";

import { activityLabel, plural, signedAmount, type CreditSummary } from "./summary";

// OneLedger Credits for the signed-in person: balance, purchased (never expire) apart from rewards
// (which may expire), what each service costs, and the ledger. Read-only; the server is the only
// authority on balances. Reached from More only when the server says credits are on.
// `buy` is the optional "Buy credits" section (iOS, shown only when packs are on sale).

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" });

export function CreditsView({ buy }: { buy?: (onBought: () => void) => ReactNode }) {
  const load = useCallback(() => fetchCreditSummary(), []);
  const q = useQuery(load);

  if (q.loading && !q.data) return <Text variant="caption" color="textMuted">Loading…</Text>;
  if (q.data && !q.data.ok) {
    return (
      <EmptyState
        title={q.data.message}
        action={q.data.reason === "unavailable" ? undefined : <Button label="Try again" variant="secondary" onPress={q.refresh} />}
      />
    );
  }
  if (!q.data) return <EmptyState title={q.error ?? "Your credits can't be shown right now."} action={<Button label="Try again" variant="secondary" onPress={q.refresh} />} />;
  return <Summary summary={q.data.summary} buy={buy?.(q.refresh)} />;
}

function Summary({ summary: s, buy }: { summary: CreditSummary; buy: ReactNode }) {
  return (
    <>
      <Card style={{ gap: 6, padding: 16 }}>
        <Text variant="caption" color="textSecondary">Available</Text>
        <Text variant="heading" testID="credits-balance">{plural(s.balance)}</Text>
        {!s.enabled ? <Text variant="caption" color="textMuted">Credits are not in use yet. Nothing is charged.</Text> : null}
      </Card>

      <Card style={{ gap: 8, padding: 16 }}>
        <Text variant="bodyStrong">Where they came from</Text>
        <Row label="Purchased · never expire" value={String(s.purchased)} testID="credits-purchased" />
        {s.byOrigin.map((o) => <Row key={o.origin} label={o.label} value={String(o.credits)} />)}
        {s.expiring.length === 0 ? (
          <Text variant="caption" color="textMuted">None of your credits are due to expire.</Text>
        ) : (
          s.expiring.map((e) => (
            <Text key={`${e.origin}:${e.expiresAt}`} variant="caption" color="textMuted">
              {plural(e.credits)} ({e.label.toLowerCase()}) expire on {formatDate(e.expiresAt)}.
            </Text>
          ))
        )}
        <Text variant="caption" color="textMuted">Rewards are used before purchased credits, soonest to expire first.</Text>
      </Card>

      {buy}

      <Card style={{ gap: 8, padding: 16 }}>
        <Text variant="bodyStrong">What they pay for</Text>
        {s.services.map((svc) => (
          <Row key={svc.service} label={svc.label} value={svc.enabled && svc.creditCost !== null ? plural(svc.creditCost) : "Not offered yet"} />
        ))}
        <Text variant="caption" color="textMuted">
          Your plan may include some of these. You&apos;re only charged when the document is delivered; if it fails, the credits come back.
        </Text>
      </Card>

      <Text variant="bodyStrong">Activity</Text>
      {s.activity.length === 0 ? (
        <EmptyState title="Nothing yet" description="Credits you get or use will appear here." />
      ) : (
        <Card style={{ gap: 10, padding: 16 }}>
          {s.activity.map((a) => (
            <View key={a.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }} testID={`credit-activity-${a.id}`}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{activityLabel(a, s.services)}</Text>
                <Text variant="caption" color="textMuted">{formatDate(a.createdAt)}{a.note ? ` · ${a.note}` : ""}</Text>
              </View>
              <Text variant="label">{signedAmount(a.amount)}</Text>
            </View>
          ))}
        </Card>
      )}

      <Text variant="caption" color="textMuted">
        Credits are for OneLedger services only. They are not money, can&apos;t be transferred or cashed out, and are never needed to record your transactions.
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
