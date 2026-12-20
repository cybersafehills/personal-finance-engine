import { useEffect, useRef, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ds";
import { fetchExport } from "@/features/account/api";
import { saveExport } from "@/features/account/save-export";
import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { makeStyles } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

/** Parent keys this by user + Space so pending exports cannot outlive their originating view. */
export function AccountExportCard() {
  const styles = useStyles();
  const t = useMessages().account.integrations;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const working = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function exportData() {
    if (working.current) return;
    working.current = true;
    setConfirm(false); setBusy(true); setNote(null);
    try {
      const result = await fetchExport();
      if (!alive.current) return;
      if (!result.ok) { setNote(result.message); return; }
      const saved = await saveExport(result.filename, result.json);
      if (alive.current) setNote(saved ? t.exportSaved : t.exportCancelled);
    } catch {
      if (alive.current) setNote(t.exportFailed);
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }

  return <>
    <MenuGroup title={t.accountData} footer={t.accountDataFooter}>
      <MenuRow icon="download" label={t.exportData} hint={t.exportHint} onPress={busy ? undefined : () => { setNote(null); setConfirm(true); }} />
      {busy ? <View style={styles.note}><Text accessibilityLiveRegion="polite" color="menuMuted">{t.preparing}</Text></View> : null}
      {note ? <View style={styles.note}><Text accessibilityLiveRegion="polite" color="menuText">{note}</Text></View> : null}
    </MenuGroup>
    <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}>
      <View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}>
        <Text variant="title" accessibilityRole="header">{t.confirmTitle}</Text>
        <Text color="menuMuted">{t.confirmBody}</Text>
        <Button label={t.prepare} fullWidth onPress={() => void exportData()} />
        <Button label={t.cancel} variant="secondary" fullWidth onPress={() => setConfirm(false)} />
      </View></View>
    </Modal>
  </>;
}

const useStyles = makeStyles(c => StyleSheet.create({
  note: { paddingHorizontal: 18, paddingBottom: 16 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 24 },
  dialog: { width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 28, padding: 24, gap: 16, backgroundColor: c.surface },
}));
