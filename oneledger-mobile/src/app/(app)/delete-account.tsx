import { firstOfMonth } from "@/lib/kigali-time";
import { router, Stack } from "expo-router";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";

import { Button, Screen, Text, TextField } from "@/components/ds";
import { HoldToConfirmButton } from "@/components/motion/HoldToConfirmButton";
import {
  cancelDeletion,
  fetchDeletion,
  fetchExport,
  scheduleDeletion,
  type DeletionResult,
} from "@/features/account/api";
import { rememberDeletion } from "@/features/auth/offline-data";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { saveExport } from "@/features/account/save-export";
import { config } from "@/lib/config";
import { useOffline } from "@/offline/offline-context";
import { unsentCount } from "@/offline/outbox";
import { radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { getMessages, useMessages } from "@/i18n/messages";
import { getLocale, INTL_TAG } from "@/i18n";

const REASON_MAX = 500;

function longDate(iso: string): string {
  return firstOfMonth(new Date(iso).toLocaleDateString(INTL_TAG[getLocale()], { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" }));
}

export default function DeleteAccount() {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useMessages().account.deletion;
  const [result, setResult] = useState<DeletionResult | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [blocker, setBlocker] = useState<"only_owner" | "sharing" | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"change" | "export" | null>(null);
  const working = useRef(false);
  const userId = useSessionUserId();
  const unsent = unsentCount(useOffline().summary);

  // The date is kept on this phone, so the offline copy goes when the account does.
  const known = result?.ok ? result.state : null;
  useEffect(() => { if (userId && known) void rememberDeletion(userId, known.scheduledFor); }, [userId, known]);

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
    setBlocker(null);
    try { await run(); }
    finally { working.current = false; setBusy(null); }
  }

  const change = (send: () => Promise<DeletionResult>) =>
    once("change", async () => {
      const next = await send();
      if (next.ok) { setResult(next); setReason(""); }
      else { setError(next.message); setBlocker(next.blocker ?? null); }
    });

  const exportData = () =>
    once("export", async () => {
      setExportNote(null);
      const next = await fetchExport();
      if (!next.ok) { setExportNote(next.message); return; }
      try {
        if (await saveExport(next.filename, next.json)) setExportNote(t.exportReady);
      } catch { setExportNote(t.saveFailed); }
    });

  const openWebsite = async () => {
    try { await Linking.openURL(`${config.apiBaseUrl}/settings/privacy/data`); }
    catch { setError(getMessages().account.menu.openBrowserFailed); }
  };

  const frame = (children: React.ReactNode) => (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: t.title, headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      {children}
      {unsent > 0 ? <Text color="attention" accessibilityRole="alert">{t.unsent(unsent)}</Text> : null}
      {error ? <Text color={blocker ? "textPrimary" : "danger"} accessibilityRole="alert">{error}</Text> : null}
      {blocker === "only_owner" ? <Button label={t.openMembers} variant="secondary" fullWidth onPress={() => router.push("/space-members")} /> : null}
      {blocker === "sharing" ? <Button label={t.openSharing} variant="secondary" fullWidth onPress={() => router.push("/account-sharing")} /> : null}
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
      <Button label={t.exportData} variant="secondary" fullWidth loading={busy === "export"} disabled={!!busy} onPress={() => void exportData()} />
      {exportNote ? <Text variant="label" color="textSecondary" accessibilityRole="alert">{exportNote}</Text> : null}
    </View>
  );

  if (!result) return frame(<ActivityIndicator accessibilityLabel={t.loading} color={colors.accent} />);

  if (!result.ok) {
    return frame(
      <>
        {heading(t.heading, result.message)}
        {result.reason === "not_ready" ? (
          <Button label={t.continueWeb} variant="secondary" fullWidth onPress={() => void openWebsite()} />
        ) : (
          <Button label={t.tryAgain} fullWidth onPress={() => void load()} />
        )}
      </>,
    );
  }

  const { enabled, scheduledFor } = result.state;

  if (scheduledFor) {
    return frame(
      <>
        {heading(t.scheduledFor(longDate(scheduledFor)), t.scheduledBody)}
        <Button label={t.cancel} fullWidth loading={busy === "change"} disabled={!!busy} onPress={() => void change(cancelDeletion)} />
        {exportBlock}
        <Button label={t.done} variant="ghost" fullWidth onPress={() => router.back()} />
      </>,
    );
  }

  if (!enabled) {
    return frame(
      <>
        {heading(t.heading, t.notAvailable)}
        {exportBlock}
      </>,
    );
  }

  return frame(
    <>
      {heading(t.heading, t.intro)}
      <View style={styles.notice}>
        <Text variant="label" color="attention">{t.exportFirst}</Text>
      </View>
      <View style={styles.notice}>
        <Text variant="label">{Platform.OS === "android" ? t.appStoreOnAndroid : t.appStore}</Text>
      </View>
      {exportBlock}
      <TextField label={t.reason} value={reason} onChangeText={setReason} maxLength={REASON_MAX} placeholder={t.reasonPlaceholder} />
      <View style={styles.block}>
        <HoldToConfirmButton
          label={t.schedule}
          loading={busy === "change"}
          disabled={!!busy}
          confirmation={{
            title: t.confirmTitle,
            message: t.confirmBody,
            confirmLabel: t.schedule,
            cancelLabel: t.keep,
          }}
          onConfirm={() => change(() => scheduleDeletion(reason))}
        />
        <Button label={t.keep} variant="secondary" fullWidth disabled={!!busy} onPress={() => router.back()} />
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
