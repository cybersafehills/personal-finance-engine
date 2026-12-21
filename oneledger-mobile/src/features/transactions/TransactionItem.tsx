import { useMessages } from "@/i18n/messages";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Badge, Text } from "@/components/ds";
import { formatDateTime, formatTime } from "@/lib/kigali-time";
import { radii, space } from "@/theme/tokens";

import { ContactAvatar } from "@/features/profile/ContactAvatar";
import { SenderAvatar } from "@/features/transfer-photos/SenderAvatar";
import type { SenderSlot } from "@/features/transfer-photos/service";
import { displayName, isBusinessPayment, isFailed, isPending, needsReview, rowName } from "./display";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { formatMoney, localizeAmount, type SupportedCurrency } from "@/lib/money";
import type { TransactionRow } from "./queries";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/** One transaction row; opens the detail screen. */
export function TransactionItem({
  transaction,
  showDate = false,
  masked,
  compact = false,
  sender,
}: {
  transaction: TransactionRow;
  /** Date + time for ungrouped lists (Home); time only under a day header. */
  showDate?: boolean;
  /** Pass `false` to always show the amount (the Transactions screen is a
   *  deliberate destination and is never masked); omit to follow privacy mode. */
  masked?: boolean;
  compact?: boolean;
  /** Set for a payment received through your payment request; adds the avatar. */
  sender?: SenderSlot;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const name = displayName(transaction);
  const { activity } = useMessages();
  const t = activity.txn;
  const { amountsHidden } = usePrivacy();
  const hidden = masked ?? amountsHidden;
  const pending = isPending(transaction), failed = isFailed(transaction);
  const currency = transaction.currency.trim();
  const supported = ["RWF", "USD", "EUR"].includes(currency);
  const amount = Number(transaction.amount_rwf);
  const formatted = !Number.isSafeInteger(amount) ? t.amountUnavailable : supported ? formatMoney(BigInt(Math.abs(amount)), currency as SupportedCurrency) : `${currency} ${localizeAmount(Math.abs(amount).toLocaleString("en-US"))}`;
  const sign = pending || failed || transaction.direction === "neutral" ? "" : transaction.direction === "in" ? "+" : "−";
  // At most one status per row, the most urgent first. Everything else is on the detail screen.
  const status: { variant: "attention" | "neutral"; label: string } | null = failed
    ? { variant: "attention", label: transaction.settlement_state === "reversed" || transaction.status === "reversed" ? t.reversed : transaction.status === "cancelled" ? t.cancelled : t.failed }
    : pending
      ? { variant: "neutral", label: transaction.status === "unknown" || transaction.settlement_state === "unknown" ? t.unconfirmed : t.pending }
      : transaction.sync_state === "failed"
        ? { variant: "attention", label: t.notSent }
        : transaction.sync_state && transaction.sync_state !== "synced"
          ? { variant: "neutral", label: t.notSynced }
          : needsReview(transaction)
            ? { variant: "attention", label: t.review }
            : null;
  const shown = rowName(name);
  const business = isBusinessPayment(transaction);
  const letters = shown.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
  const when = showDate ? formatDateTime(transaction.occurred_at) : formatTime(transaction.occurred_at);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sender?.name && sender.name !== name ? t.openDetailsFrom(name, sender.name) : t.openDetails(name)}
      onPress={() =>
        router.push({ pathname: "/transaction/[id]", params: { id: transaction.id } })
      }
      style={({ pressed }) => [styles.row, compact && styles.compact, pressed && styles.pressed]}
    >
      {/* A payment received through your request shows the photo its sender shared. */}
      {sender ? <SenderAvatar slot={sender} fallbackName={name} size={44} /> : (
        letters || business
          ? <ContactAvatar name={shown} kind={business ? "merchant" : "person"} size={44} />
          : (
            // Decoration: the name beside it says who, so screen readers skip it (as with the photo).
            <View style={[styles.icon, transaction.direction === "in" && styles.iconIn]} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Feather name={transaction.direction === "in" ? "arrow-down-left" : "arrow-up-right"} size={19} color={colors.textPrimary} />
            </View>
          )
      )}
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>{shown}</Text>
        <View style={styles.meta}>
          <Text variant="caption" color="textMuted" numberOfLines={1} style={styles.metaText}>
            {activity.categoryName(transaction.category ?? "Uncategorized")}
          </Text>
          {sender?.name && sender.name !== name ? <Text variant="caption" color="textMuted" numberOfLines={1} style={styles.metaText}>{t.fromSender(sender.name)}</Text> : null}
          {status ? <Badge variant={status.variant}>{status.label}</Badge> : null}
        </View>
      </View>
      <View style={styles.right}>
        <Text variant="bodyStrong" tabular numberOfLines={1} color={pending || failed ? "textMuted" : transaction.direction === "in" ? "moneyPositive" : "textPrimary"} accessibilityLabel={hidden ? activity.home.amountHiddenLabel : undefined}>{hidden ? "••••••" : `${sign}${formatted}`}</Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>{when}</Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radii.control },
  compact: { paddingHorizontal: 0, minHeight: 64 },
  pressed: { backgroundColor: colors.background },
  icon: { width: 44, height: 44, borderRadius: radii.pill, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  iconIn: { backgroundColor: colors.moneyPositiveBg },
  text: { flex: 1, minWidth: 0, gap: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: space[1] },
  metaText: { flexShrink: 1 },
  right: { flexShrink: 0, maxWidth: "46%", alignItems: "flex-end", gap: 2 },
}));
