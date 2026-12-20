import { useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ds";
import { reviewPrompt } from "@/features/transactions/display";
import type { TransactionRow } from "@/features/transactions/queries";
import type { SenderSlot } from "@/features/transfer-photos/service";
import { TransactionItem } from "@/features/transactions/TransactionItem";
import { space } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";

/** A review-queue transaction with its one-tap decisions underneath. */
export function ReviewCard({
  transaction,
  sender,
  busy,
  error,
  onConfirm,
  onDismiss,
}: {
  transaction: TransactionRow;
  sender?: SenderSlot;
  busy: boolean;
  error: string | null;
  onConfirm(): void;
  onDismiss(): void;
}) {
  const styles = useStyles();
  const t = useMessages().activity.inbox;
  const prompt = reviewPrompt(transaction);
  return (
    <View style={styles.card}>
      <TransactionItem transaction={transaction} showDate masked={false} sender={sender} />
      <View style={styles.body}>
        <Text variant="label" color="textSecondary">
          {prompt.message}
        </Text>
        {error ? (
          <Text variant="caption" color="attention" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {prompt.confirmLabel ? (
            <Button label={prompt.confirmLabel} loading={busy} disabled={busy} onPress={onConfirm} />
          ) : null}
          <Button label={prompt.dismissLabel} variant="secondary" disabled={busy} onPress={onDismiss} />
          <Button
            label={t.pickAnother}
            variant="ghost"
            disabled={busy}
            onPress={() =>
              router.push({ pathname: "/category/[id]", params: { id: transaction.id } })
            }
          />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  card: { backgroundColor: colors.surface, paddingBottom: space[3] },
  body: { paddingHorizontal: space[3], gap: space[2] },
  actions: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
}));
