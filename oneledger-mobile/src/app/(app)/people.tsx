import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { fetchPeople } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, FilterBar, ListGroup, ListRow, Screen, ScreenHeader, Text, TextField, SkeletonRows } from "@/components/ds";
import { ContactAvatar } from "@/features/profile/ContactAvatar";
import { sortTransactions } from "@/features/people/actions";
import { KIND_LABEL, KIND_VARIANT, flowText, personSummary } from "@/features/people/display";
import type { PersonKind } from "@/features/people/types";
import { getTrustedRecipients } from "@/features/pay/recipients";
import { formatLocalMsisdn } from "@/features/pay/target";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";

// People and merchants you have paid or been paid by, grouped from your
// transactions. Grouping is by phone number or merchant code where there is
// one; otherwise by name only, and we say so.

const FILTERS = ["all", "person", "merchant", "unknown"] as const;

export default function People() {
  const m = useMessages().spaces;
  const t = m.people.list;
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<PersonKind | "all">("all");
  const [sorting, setSorting] = useState(false);
  const [sortError, setSortError] = useState<string | null>(null);
  const [sortDone, setSortDone] = useState<string | null>(null);

  // Search as you type, but only ask the server once typing pauses.
  useEffect(() => {
    const t = setTimeout(() => setQ(text), 350);
    return () => clearTimeout(t);
  }, [text]);

  const key = `${q}|${kind}`;
  const load = useCallback(
    async () => ({ key, result: await fetchPeople({ q, kind: kind === "all" ? undefined : kind }) }),
    [key, q, kind],
  );
  const { data, loading, refresh } = useQuery(load);

  // Contacts you saved from the Pay form. They are not in the list below until
  // your first payment to them is recorded, so they get their own section here.
  const loadSaved = useCallback(() => getTrustedRecipients().catch(() => []), []);
  const { data: savedAll } = useQuery(loadSaved);
  const needle = q.trim().toLowerCase();
  const saved = (savedAll ?? []).filter((r) => {
    if (kind === "unknown") return false;
    if (kind === "person" && r.kind !== "phone") return false;
    if (kind === "merchant" && r.kind !== "merchant") return false;
    if (!(r.kind === "phone" ? r.msisdn : r.merchantCode)) return false;
    return !needle || r.name.toLowerCase().includes(needle) || (r.msisdn ?? r.merchantCode ?? "").includes(needle);
  });
  const switching = data !== null && data.key !== key;
  const result = data && !switching ? data.result : null;

  async function sortNow(workspaceId: string) {
    setSorting(true);
    setSortError(null);
    setSortDone(null);
    const res = await sortTransactions(workspaceId);
    setSorting(false);
    if (!res.ok) return setSortError(res.message);
    const n = res.value.linked;
    setSortDone(n > 0 ? t.sorted(n) : t.nothingSorted);
    refresh();
  }

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} />

      <TextField label={t.search} value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
      <FilterBar label={t.show} allLabel={null} options={FILTERS.map((f) => ({ value: f, label: t.filter[f] }))} value={kind} onChange={(v) => v && setKind(v as typeof kind)} showLabel={false} />

      {saved.length > 0 ? (
        <ListGroup title={t.savedTitle} footer={t.savedFooter}>
          {saved.map((r) => (
            <ListRow
              key={r.id}
              icon={r.kind === "phone" ? "user" : "shopping-bag"}
              label={r.name}
              hint={r.msisdn ? formatLocalMsisdn(r.msisdn) : t.merchantCode(r.merchantCode ?? "")}
              value={<Badge variant={r.kind === "phone" ? "accent" : "neutral"}>{r.kind === "phone" ? t.person : t.merchant}</Badge>}
              onPress={() =>
                router.push({ pathname: "/pay-new", params: { type: r.kind === "phone" ? "pay_person" : "pay_merchant", saved: r.id } })
              }
            />
          ))}
          <ListRow icon="edit-2" label={t.manageSaved} onPress={() => router.push("/recipients")} />
        </ListGroup>
      ) : null}

      {(loading && !data) || switching ? (
        <SkeletonRows count={5} label={t.loading} />
      ) : result && !result.ok ? (
        <EmptyState
          title={m.bearer(result.message)}
          action={result.reason === "unavailable" ? undefined : <Button label={t.tryAgain} variant="secondary" onPress={refresh} />}
        />
      ) : result && result.ok ? (
        <>
          {result.sortable > 0 ? (
            <Card style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">
                {t.notSorted(result.sortable)}
              </Text>
              <Button label={t.sortNow} variant="secondary" loading={sorting} onPress={() => sortNow(result.workspaceId)} />
              {sortError ? (
                <Text variant="caption" color="attention" accessibilityRole="alert">
                  {sortError}
                </Text>
              ) : null}
            </Card>
          ) : null}
          {sortDone ? (
            <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">
              {sortDone}
            </Text>
          ) : null}
          {result.unresolved - result.sortable > 0 ? (
            <Text variant="caption" color="textMuted">
              {t.noName(result.unresolved - result.sortable)}
            </Text>
          ) : null}

          {result.people.length === 0 ? (
            <EmptyState
              variant="setup"
              title={q || kind !== "all" ? t.noMatches : t.noPeople}
              description={q || kind !== "all" ? t.tryDifferent : t.appearOnce}
            />
          ) : (
            <>
              {result.people.map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={t.open(personSummary(p))}
                  onPress={() => router.push({ pathname: "/person/[id]", params: { id: p.id } })}
                >
                  <Card style={{ gap: space[1] }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] }}>
                      <ContactAvatar name={p.displayName} kind={p.kind === "merchant" ? "merchant" : "person"} size={40} />
                      <Text variant="bodyStrong" style={{ flexShrink: 1, flexGrow: 1 }}>
                        {p.displayName}
                      </Text>
                      <Badge variant={KIND_VARIANT[p.kind]}>{KIND_LABEL[p.kind]}</Badge>
                    </View>
                    {p.currencies.map((c) => (
                      <Text key={c.currency} variant="label" color="textSecondary">
                        {flowText(c)}
                      </Text>
                    ))}
                    <Text variant="caption" color="textMuted">
                      {t.count(p.txnCount, p.confidence === "low")}
                    </Text>
                  </Card>
                </Pressable>
              ))}
              {result.total > result.people.length ? (
                <Text variant="caption" color="textMuted">
                  {t.showingFirst(result.people.length, result.total)}
                </Text>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}
