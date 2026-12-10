import { useEffect, useRef, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ds";
import { fetchExport } from "@/features/account/api";
import { saveExport } from "@/features/account/save-export";
import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { makeStyles } from "@/theme/ThemeProvider";

/** Parent keys this by user + Space so pending exports cannot outlive their originating view. */
export function AccountExportCard() {
  const styles = useStyles();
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
      if (alive.current) setNote(saved ? "Your account export was saved or shared." : "Export cancelled. No file was saved by this action.");
    } catch {
      if (alive.current) setNote("Couldn’t prepare or save your export. Please try again.");
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }

  return <>
    <MenuGroup title="Account data" footer="Includes your account’s personal and financial data, across Spaces. Display privacy masks do not apply to this file.">
      <MenuRow icon="download" label="Export my data" hint="Save or share a JSON file" onPress={busy ? undefined : () => { setNote(null); setConfirm(true); }} />
      {busy ? <View style={styles.note}><Text accessibilityLiveRegion="polite" color="menuMuted">Preparing your export…</Text></View> : null}
      {note ? <View style={styles.note}><Text accessibilityLiveRegion="polite" color="menuText">{note}</Text></View> : null}
    </MenuGroup>
    <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}>
      <View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}>
        <Text variant="title" accessibilityRole="header">Export your account data?</Text>
        <Text color="menuMuted">Your file contains full personal and financial records, even when balances are hidden. Choose carefully where you save or share it.</Text>
        <Button label="Prepare export" fullWidth onPress={() => void exportData()} />
        <Button label="Cancel export" variant="secondary" fullWidth onPress={() => setConfirm(false)} />
      </View></View>
    </Modal>
  </>;
}

const useStyles = makeStyles(c => StyleSheet.create({
  note: { paddingHorizontal: 18, paddingBottom: 16 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 24 },
  dialog: { width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 28, padding: 24, gap: 16, backgroundColor: c.surface },
}));
