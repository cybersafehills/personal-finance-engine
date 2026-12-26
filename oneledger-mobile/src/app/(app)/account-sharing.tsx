import { router, Stack } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, SegmentedControl, SelectField, Text } from "@/components/ds";
import { useMoreFlags } from "@/features/more/flags-cache";
import {
  loadSharedSources,
  makePrivate,
  MODE_LABELS,
  pauseSharing,
  resumeSharing,
  shareSource,
  stopSharing,
  type Result,
  type ShareLink,
  type SharedSource,
  type ShareMode,
} from "@/features/sharing/sharing";
import { ActionProblem, type Problem } from "@/features/plan/ActionProblem";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { PROVIDER_LABEL } from "@/features/wallets/display";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { getMessages, useMessages } from "@/i18n/messages";

type Household = { id: string; name: string };

export default function AccountSharing() {
  const { colors } = useTheme();
  const t = useMessages().account.sharing;
  const { spaces } = useActiveSpace();
  const flags = useMoreFlags();
  const load = useCallback(() => loadSharedSources(), []);
  const { data, error, refresh } = useQuery(load);
  // Shown in the card that was pressed: the top of a long page is out of sight.
  const [problem, setProblem] = useState<{ sourceId: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  const households: Household[] = spaces.filter((s) => s.kind === "household" && s.role !== "viewer");
  // Only an explicit yes offers new sharing. Existing shares can always be reduced.
  const canWiden = flags?.spaces === true;

  /** One change at a time. The list is read again even after a failure, which may be partial. */
  async function change(sourceId: string, run: () => Promise<Result>): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const result = await run();
      if (!result.ok) setProblem({ sourceId, message: result.message });
      return result.ok;
    } catch {
      setProblem({ sourceId, message: t.saveFailed });
      return false;
    } finally {
      refresh();
      working.current = false;
      setBusy(false);
    }
  }

  const confirm = (sourceId: string, title: string, body: string, action: string, destructive: boolean, run: () => Promise<Result>) =>
    Alert.alert(title, body, [
      { text: t.cancel, style: "cancel" },
      { text: action, style: destructive ? "destructive" : "default", onPress: () => void change(sourceId, run) },
    ]);

  return (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: t.title, headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">{t.title}</Text>
        <Text color="textMuted">{t.intro}</Text>
      </View>
      {data && error ? <Text variant="label" color="attention">{t.refreshFailed}</Text> : null}
      {flags && !canWiden ? <Text variant="label" color="attention">{t.noNewSharing}</Text> : null}

      {!data ? (
        error
          ? <EmptyState title={error} action={<Button label={t.tryAgain} onPress={refresh} />} />
          : <ActivityIndicator accessibilityLabel={t.loading} color={colors.accent} />
      ) : data.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyBody} action={<Button label={t.accounts} onPress={() => router.push("/accounts")} />} />
      ) : (
        <>
          {data.map((source) => (
            <SourceCard
              key={source.id}
              source={source}
              problem={problem?.sourceId === source.id ? problem : null}
              households={households}
              canWiden={canWiden}
              busy={busy}
              onShare={(householdId, mode, isDefault) => change(source.id, () => shareSource(source.id, householdId, mode, isDefault))}
              onPause={(link) => void change(source.id, () => pauseSharing(source.id, link.workspaceId))}
              onResume={(link) => confirm(source.id, t.resumeTitle, t.resumeBody(nameOf(link), link.mode === "share_account", source.name), t.resume, false, () => resumeSharing(source.id, link.workspaceId))}
              onStop={(link) => confirm(source.id, t.stopTitle, t.stopBody(nameOf(link), source.name), t.stop, true, () => stopSharing(source.id, link.workspaceId))}
              onPrivate={() => confirm(source.id, t.privateTitle(source.name), t.privateBody, t.makePrivate, true, () => makePrivate(source))}
            />
          ))}
          {households.length === 0 ? (
            <MenuGroup footer={t.noHousehold}>
              <MenuRow role="link" icon="users" label={t.spaces} onPress={() => router.push("/space-members")} />
            </MenuGroup>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const nameOf = (link: ShareLink) => link.workspaceName ?? getMessages().account.sharing.aHousehold;

function SourceCard({ source, problem, households, canWiden, busy, onShare, onPause, onResume, onStop, onPrivate }: {
  source: SharedSource; problem: Problem | null; households: Household[]; canWiden: boolean; busy: boolean;
  onShare(householdId: string, mode: ShareMode, isDefault: boolean): Promise<boolean>;
  onPause(link: ShareLink): void; onResume(link: ShareLink): void; onStop(link: ShareLink): void; onPrivate(): void;
}) {
  const t = useMessages().account.sharing;
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  // The narrower choice is the starting one.
  const [mode, setMode] = useState<ShareMode>("share_transactions");
  const [isDefault, setIsDefault] = useState(false);
  const targets = households.filter((h) => !source.links.some((l) => l.workspaceId === h.id));
  const chosen = targets.find((h) => h.id === target) ?? (targets.length === 1 ? targets[0] : null);
  const isPrivate = source.ceiling === "personal_only";
  const close = () => { setAdding(false); setTarget(null); setMode("share_transactions"); setIsDefault(false); };

  return (
    <Card style={styles.gap}>
      <View style={styles.gapSmall}>
        <Text variant="bodyStrong">{source.name}</Text>
        <Text variant="caption" color="textMuted">
          {[PROVIDER_LABEL[source.provider] ?? t.account, source.currency, source.maskedIdentifier].filter(Boolean).join(" · ")}
        </Text>
        <Badge variant={isPrivate ? "neutral" : "accent"}>{source.ceiling === "personal_only" ? t.private : t.modes[source.ceiling]}</Badge>
      </View>

      {source.links.map((link) => (
        <View key={link.workspaceId} style={styles.gapSmall}>
          <Text variant="label">{nameOf(link)}</Text>
          <Text variant="caption" color={link.paused ? "attention" : "textMuted"}>
            {[t.modes[link.mode], link.paused ? t.paused : t.sharing, link.isDefault ? t.defaultHere : null].filter(Boolean).join(" · ")}
          </Text>
          {link.mode === "share_transactions" ? <Text variant="caption" color="attention">{t.transactionsWarning}</Text> : null}
          <View style={styles.row}>
            {!link.paused ? <Button label={t.pause} accessibilityLabel={t.pauseA11y(source.name, nameOf(link))} variant="secondary" size="sm" disabled={busy} onPress={() => onPause(link)} />
              : canWiden ? <Button label={t.resume} accessibilityLabel={t.resumeA11y(source.name, nameOf(link))} variant="secondary" size="sm" disabled={busy} onPress={() => onResume(link)} /> : null}
            <Button label={t.stop} accessibilityLabel={t.stopA11y(source.name, nameOf(link))} variant="destructive" size="sm" disabled={busy} onPress={() => onStop(link)} />
          </View>
        </View>
      ))}

      {adding && canWiden && targets.length ? (
        <View style={styles.gap}>
          <SelectField label={t.household} value={chosen?.id ?? null} placeholder={t.chooseHousehold} onChange={(id) => id && setTarget(id)} options={targets.map((h) => ({ value: h.id, label: h.name }))} />
          <Text variant="label" color="textSecondary">{t.whatCanSee}</Text>
          <SegmentedControl label={t.whatCanSee} value={mode} onChange={setMode} options={(Object.keys(MODE_LABELS) as ShareMode[]).map((m) => ({ value: m, label: t.modes[m] }))} />
          <Text variant="caption" color="textMuted">{t.meaning[mode]}</Text>
          <MenuGroup>
            <MenuRow label={t.sendHere} toggle={isDefault} onToggle={setIsDefault} />
          </MenuGroup>
          <Button label={chosen ? t.shareWith(chosen.name) : t.chooseHousehold} fullWidth loading={busy} disabled={!chosen} onPress={() => { if (chosen) void onShare(chosen.id, mode, isDefault).then((saved) => { if (saved) close(); }); }} />
          <Button label={t.cancel} variant="ghost" fullWidth disabled={busy} onPress={close} />
        </View>
      ) : canWiden && targets.length ? (
        <Button label={t.shareWithHousehold} accessibilityLabel={t.shareA11y(source.name)} variant="secondary" fullWidth disabled={busy} onPress={() => setAdding(true)} />
      ) : null}

      <ActionProblem problem={problem} />
      {!isPrivate ? <Button label={t.makePrivate} accessibilityLabel={t.privateA11y(source.name)} variant="ghost" fullWidth disabled={busy} onPress={onPrivate} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  gap: { gap: space[3] },
  gapSmall: { gap: space[2] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
