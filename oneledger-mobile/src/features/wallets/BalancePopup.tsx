import * as Linking from "expo-linking";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Button, Text, TextField } from "@/components/ds";
import { buildTelHref } from "@/features/ussd/capability";
import { getMessages, useMessages } from "@/i18n/messages";
import { amountReading, amountRefusal } from "@/lib/amount-input";
import { radii, space } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";

import { balanceCheckCode } from "./balance-prompt";
import { parseBalanceInput } from "./display";
import { recordBalance } from "./record";
import type { Wallet } from "./types";

export type NewWallet = { id: string; name: string; provider: string; currency: Wallet["currency"] };

/**
 * Asks for a new wallet's balance in a box on top of the page it was added on, the same way for
 * a bank account as for mobile money, so no wallet is left showing "-". "Not now" keeps the wallet.
 */
export function BalancePopup({ wallet, onClose }: { wallet: NewWallet; onClose(saved: boolean): void }) {
  const styles = useStyles();
  const w = useMessages().balance;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false); // a double tap records one balance
  const decimals = wallet.currency === "RWF" ? 0 : 2;
  const code = wallet.currency === "RWF" ? balanceCheckCode(wallet.provider) : null;

  async function dial(c: string) {
    try { await Linking.openURL(buildTelHref(c)); }
    catch { setError(getMessages().balance.dialFailed(c)); }
  }

  async function save() {
    if (inFlight.current) return;
    const amountMinor = parseBalanceInput(text, decimals);
    if (amountMinor === null) return setError(decimals === 0 ? w.wholeNumber : amountRefusal(text, wallet.currency, w.amountCents));
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const result = await recordBalance({ accountId: wallet.id, amountMinor }).catch(() => ({ ok: false as const, message: w.saveFailed }));
    if (result.ok) return onClose(true);
    inFlight.current = false;
    setBusy(false);
    setError(result.message);
  }

  const later = () => { if (!busy) onClose(false); };
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={later}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.head}>
            <WalletLogo provider={wallet.provider} name={wallet.name} size={40} />
            <View style={styles.titles}>
              <Text variant="heading" accessibilityRole="header">{w.popupTitle(wallet.name)}</Text>
              <Text variant="caption" color="textSecondary">{w.popupBody}</Text>
            </View>
          </View>
          <TextField
            label={w.field(wallet.currency)}
            value={text}
            onChangeText={(v) => { setText(v); if (error) setError(null); }}
            keyboardType={decimals === 0 ? "number-pad" : "decimal-pad"}
            autoComplete="off"
            autoFocus
            editable={!busy}
            placeholder={decimals === 0 ? w.placeholderWhole : w.placeholderCents}
            error={error ?? undefined}
            help={amountReading(text, wallet.currency) ?? undefined}
          />
          {code ? <Button label={w.checkWith(code)} variant="ghost" size="sm" onPress={() => void dial(code)} accessibilityHint={w.dialHint} /> : null}
          <Button label={w.save} fullWidth loading={busy} disabled={!text.trim()} onPress={() => void save()} />
          <Button label={w.notNow} variant="ghost" fullWidth disabled={busy} onPress={later} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: space[4] },
  card: { width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: colors.surface, borderRadius: radii.card, padding: space[4], gap: space[3] },
  head: { flexDirection: "row", alignItems: "center", gap: space[3] },
  titles: { flex: 1, gap: space[1] },
}));
