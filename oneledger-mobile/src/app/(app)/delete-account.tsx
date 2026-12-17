import { router, Stack } from "expo-router";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Button, Screen, Text, TextField } from "@/components/ds";
import { HoldToConfirmButton } from "@/components/motion/HoldToConfirmButton";
import {
  cancelDeletion,
  fetchDeletion,
  fetchExport,
  scheduleDeletion,
  type DeletionResult,
} from "@/features/account/api";
import { saveExport } from "@/features/account/save-export";
import { config } from "@/lib/config";
import { radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

const REASON_MAX = 500;

function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" });
}

export default function DeleteAccount() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [result, setResult] = useState<DeletionResult | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"change" | "export" | null>(null);
  const working = useRef(false);

  const load = useCallback(async () => {
    setResult(null);
    setResult(await fetchDeletion());
  }, []);

  useEffect(() => {
    let active = true;
    fetchDeletion().then((next) => { if (active) setResult(next); });
    return () => { active = false; };
  }, []);

  /** One request at a time, so a double tap cannot send two. */
  async function once(kind: "change" | "export", run: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(kind);
    setError(null);
    try { await run(); }
    finally { working.current = false; setBusy(null); }
  }

  const change = (send: () => Promise<DeletionResult>) =>
    once("change", async () => {
      const next = await send();
      if (next.ok) { setResult(next); setReason(""); }
      else setError(next.message);
    });

  const exportData = () =>
    once("export", async () => {
      setExportNote(null);
      const next = await fetchExport();
      if (!next.ok) { setExportNote(next.message); return; }
      try {
        if (await saveExport(next.filename, next.json)) setExportNote("Your export is ready where you saved or sent it.");
      } catch { setExportNote("Couldn't save the file. Please try again."); }
    });

  const openWebsite = async () => {
    try { await Linking.openURL(`${config.apiBaseUrl}/settings/privacy/data`); }
    catch { setError("Couldn't open your browser. Please try again."); }
  };

  const frame = (children: React.ReactNode) => (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: "Delete account", headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      {children}
      {error ? <Text color="danger" accessibilityRole="alert">{error}</Text> : null}
    </Screen>
  );

  const heading = (title: string, body: string) => (
    <View style={styles.heading}>
      <Text variant="display" accessibilityRole="header">{title}</Text>
      <Text color="textSecondary">{body}</Text>
    </View>
  );

  const exportBlock = (
    <View style={styles.block}>
      <Button label="Export my data" variant="secondary" fullWidth loading={busy === "export"} disabled={!!busy} onPress={() => void exportData()} />
      {exportNote ? <Text variant="label" color="textSecondary" accessibilityRole="alert">{exportNote}</Text> : null}
    </View>
  );

  if (!result) return frame(<ActivityIndicator accessibilityLabel="Loading" color={colors.accent} />);

  if (!result.ok) {
    return frame(
      <>
        {heading("Delete your account", result.message)}
        {result.reason === "not_ready" ? (
          <Button label="Continue on the website" variant="secondary" fullWidth onPress={() => void openWebsite()} />
        ) : (
          <Button label="Try again" fullWidth onPress={() => void load()} />
        )}
      </>,
    );
  }

  const { enabled, scheduledFor } = result.state;

  if (scheduledFor) {
    return frame(
      <>
        {heading(`Deletion scheduled for ${longDate(scheduledFor)}`, "Your account and its data will be permanently removed on that date. You can cancel any time before then.")}
        <Button label="Cancel deletion" fullWidth loading={busy === "change"} disabled={!!busy} onPress={() => void change(cancelDeletion)} />
        {exportBlock}
        <Button label="Done" variant="ghost" fullWidth onPress={() => router.back()} />
      </>,
    );
  }

  if (!enabled) {
    return frame(
      <>
        {heading("Delete your account", "Account deletion isn't available yet. You can still export your data.")}
        {exportBlock}
      </>,
    );
  }

  return frame(
    <>
      {heading("Delete your account", "This schedules permanent deletion of your account and its data in 30 days. You can cancel within the 30 days.")}
      <View style={styles.notice}>
        <Text variant="label" color="attention">Export your data first if you want to keep it.</Text>
      </View>
      <View style={styles.notice}>
        <Text variant="label">Deleting your account does not cancel an App Store subscription. Cancel it in Settings &gt; your name &gt; Subscriptions, or you will keep being charged.</Text>
      </View>
      {exportBlock}
      <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={REASON_MAX} placeholder="Tell us why you're leaving" />
      <View style={styles.block}>
        <HoldToConfirmButton
          label="Schedule deletion"
          loading={busy === "change"}
          disabled={!!busy}
          confirmation={{
            title: "Schedule account deletion?",
            message: "Your account and its data will be permanently removed in 30 days. You can cancel before then.",
            confirmLabel: "Schedule deletion",
            cancelLabel: "Keep my account",
          }}
          onConfirm={() => change(() => scheduleDeletion(reason))}
        />
        <Button label="Keep my account" variant="secondary" fullWidth disabled={!!busy} onPress={() => router.back()} />
      </View>
    </>,
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  heading: { gap: space[2] },
  block: { gap: space[2] },
  notice: { padding: space[4], borderRadius: radii.control, backgroundColor: colors.attentionBg },
}));
