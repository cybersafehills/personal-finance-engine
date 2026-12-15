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
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { PROVIDER_LABEL } from "@/features/wallets/display";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const MODE_MEANING: Record<ShareMode, string> = {
  share_transactions: "Shares the transactions you put in this household. This may not hide the balance: a transaction can include the balance left after it. If your balance must stay private, don't share this account.",
  share_account: "They also see the account's balance, where the provider gives one.",
};

type Household = { id: string; name: string };

export default function AccountSharing() {
  const { colors } = useTheme();
  const { spaces } = useActiveSpace();
  const flags = useMoreFlags();
  const load = useCallback(() => loadSharedSources(), []);
  const { data, error, refresh } = useQuery(load);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  const households: Household[] = spaces.filter((s) => s.kind === "household" && s.role !== "viewer");
  // Only an explicit yes offers new sharing. Existing shares can always be reduced.
  const canWiden = flags?.spaces === true;

  /** One change at a time. The list is read again even after a failure, which may be partial. */
  async function change(run: () => Promise<Result>): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const result = await run();
      if (!result.ok) setMessage(result.message);
      return result.ok;
    } catch {
      setMessage("Couldn't save that change. Check your connection and try again.");
      return false;
    } finally {
      refresh();
      working.current = false;
      setBusy(false);
    }
  }

  const confirm = (title: string, body: string, action: string, destructive: boolean, run: () => Promise<Result>) =>
    Alert.alert(title, body, [
      { text: "Cancel", style: "cancel" },
      { text: action, style: destructive ? "destructive" : "default", onPress: () => void change(run) },
    ]);

  return (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: "Account sharing", headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">Account sharing</Text>
        <Text color="textMuted">Choose what each household can see of your accounts. Nothing is shared until you say so.</Text>
      </View>
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {data && error ? <Text variant="label" color="attention">Couldn&apos;t refresh. This may not show the latest sharing.</Text> : null}
      {flags && !canWiden ? <Text variant="label" color="attention">New sharing isn&apos;t available right now. You can still pause or stop existing sharing.</Text> : null}

      {!data ? (
        error
          ? <EmptyState title={error} action={<Button label="Try again" onPress={refresh} />} />
          : <ActivityIndicator accessibilityLabel="Loading your accounts" color={colors.accent} />
      ) : data.length === 0 ? (
        <EmptyState title="No accounts yet" description="Add one under Financial accounts." action={<Button label="Financial accounts" onPress={() => router.push("/accounts")} />} />
      ) : (
        <>
          {data.map((source) => (
            <SourceCard
              key={source.id}
              source={source}
              households={households}
              canWiden={canWiden}
              busy={busy}
              onShare={(householdId, mode, isDefault) => change(() => shareSource(source.id, householdId, mode, isDefault))}
              onPause={(link) => void change(() => pauseSharing(source.id, link.workspaceId))}
              onResume={(link) => confirm("Resume sharing?", `${nameOf(link)} will see ${link.mode === "share_account" ? "the balance and transactions" : "the shared transactions"} of ${source.name} again.`, "Resume", false, () => resumeSharing(source.id, link.workspaceId))}
              onStop={(link) => confirm("Stop sharing?", `${nameOf(link)} will lose access to ${source.name}.`, "Stop sharing", true, () => stopSharing(source.id, link.workspaceId))}
              onPrivate={() => confirm(`Make ${source.name} private?`, "Every household loses access to it immediately.", "Make private", true, () => makePrivate(source))}
            />
          ))}
          {households.length === 0 ? (
            <MenuGroup footer="You're not in a household yet. Create one to start sharing an account.">
              <MenuRow role="link" icon="users" label="Spaces & members" onPress={() => router.push("/space-members")} />
            </MenuGroup>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const nameOf = (link: ShareLink) => link.workspaceName ?? "A household";

function SourceCard({ source, households, canWiden, busy, onShare, onPause, onResume, onStop, onPrivate }: {
  source: SharedSource; households: Household[]; canWiden: boolean; busy: boolean;
  onShare(householdId: string, mode: ShareMode, isDefault: boolean): Promise<boolean>;
  onPause(link: ShareLink): void; onResume(link: ShareLink): void; onStop(link: ShareLink): void; onPrivate(): void;
}) {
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
          {[PROVIDER_LABEL[source.provider] ?? "Account", source.currency, source.maskedIdentifier].filter(Boolean).join(" · ")}
        </Text>
        <Badge variant={isPrivate ? "neutral" : "accent"}>{source.ceiling === "personal_only" ? "Private" : MODE_LABELS[source.ceiling]}</Badge>
      </View>

      {source.links.map((link) => (
        <View key={link.workspaceId} style={styles.gapSmall}>
          <Text variant="label">{nameOf(link)}</Text>
          <Text variant="caption" color={link.paused ? "attention" : "textMuted"}>
            {[MODE_LABELS[link.mode], link.paused ? "Paused" : "Sharing", link.isDefault ? "New transactions go here" : null].filter(Boolean).join(" · ")}
          </Text>
          {link.mode === "share_transactions" ? <Text variant="caption" color="attention">&quot;Transactions only&quot; may not hide your balance from this household.</Text> : null}
          <View style={styles.row}>
            {!link.paused ? <Button label="Pause" accessibilityLabel={`Pause sharing ${source.name} with ${nameOf(link)}`} variant="secondary" size="sm" disabled={busy} onPress={() => onPause(link)} />
              : canWiden ? <Button label="Resume" accessibilityLabel={`Resume sharing ${source.name} with ${nameOf(link)}`} variant="secondary" size="sm" disabled={busy} onPress={() => onResume(link)} /> : null}
            <Button label="Stop sharing" accessibilityLabel={`Stop sharing ${source.name} with ${nameOf(link)}`} variant="destructive" size="sm" disabled={busy} onPress={() => onStop(link)} />
          </View>
        </View>
      ))}

      {adding && canWiden && targets.length ? (
        <View style={styles.gap}>
          <SelectField label="Household" value={chosen?.id ?? null} placeholder="Choose a household" onChange={(id) => id && setTarget(id)} options={targets.map((h) => ({ value: h.id, label: h.name }))} />
          <Text variant="label" color="textSecondary">What can this household see?</Text>
          <SegmentedControl label="What can this household see?" value={mode} onChange={setMode} options={(Object.keys(MODE_LABELS) as ShareMode[]).map((m) => ({ value: m, label: MODE_LABELS[m] }))} />
          <Text variant="caption" color="textMuted">{MODE_MEANING[mode]}</Text>
          <MenuGroup>
            <MenuRow label="Send new transactions here" toggle={isDefault} onToggle={setIsDefault} />
          </MenuGroup>
          <Button label={chosen ? `Share with ${chosen.name}` : "Choose a household"} fullWidth loading={busy} disabled={!chosen} onPress={() => { if (chosen) void onShare(chosen.id, mode, isDefault).then((saved) => { if (saved) close(); }); }} />
          <Button label="Cancel" variant="ghost" fullWidth disabled={busy} onPress={close} />
        </View>
      ) : canWiden && targets.length ? (
        <Button label="Share with a household" accessibilityLabel={`Share ${source.name} with a household`} variant="secondary" fullWidth disabled={busy} onPress={() => setAdding(true)} />
      ) : null}

      {!isPrivate ? <Button label="Make private" accessibilityLabel={`Make ${source.name} private`} variant="ghost" fullWidth disabled={busy} onPress={onPrivate} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  gap: { gap: space[3] },
  gapSmall: { gap: space[2] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
