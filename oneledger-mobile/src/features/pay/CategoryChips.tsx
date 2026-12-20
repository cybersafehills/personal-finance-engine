import { router } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { Chip, Text } from "@/components/ds";
import { getCategoryOptions } from "@/features/categories/queries";
import { correctCategory, ReviewActionError } from "@/features/review/actions";
import { getTransactionById } from "@/features/transactions/queries";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

import { getLinkedTransactionId } from "./linked";
import { useMessages } from "@/i18n/messages";

const SHOWN = 5;

/**
 * "Add to expense category" on a successful payment, using the Space's own
 * categories. A category belongs to a recorded transaction, so this appears only
 * once the payment has been matched to one. It changes this transaction only.
 */
export function CategoryChips({ intentId, onLeave }: { intentId: string; /** Called before another screen opens, so a pop-up can get out of its way. */ onLeave?(): void }) {
  const load = useCallback(async () => {
    const transactionId = await getLinkedTransactionId(intentId);
    if (!transactionId) return null;
    const [transaction, options] = await Promise.all([getTransactionById(transactionId), getCategoryOptions()]);
    return transaction ? { transaction, options } : null;
  }, [intentId]);
  const { data, loading } = useQuery(load, { refreshIntervalMs: 15000 });
  const m = useMessages().pay;
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!data) {
    return loading ? null : (
      <Text variant="caption" color="textMuted">
        {m.category.waiting}
      </Text>
    );
  }
  const current = saved ?? data.transaction.category;
  const first = data.options.slice(0, SHOWN);
  const names = current && !first.includes(current) ? [current, ...first.slice(0, SHOWN - 1)] : first;

  async function pick(name: string) {
    if (busy || !data || name === current) return;
    setBusy(true);
    setProblem(null);
    try {
      await correctCategory(data.transaction.id, name, null, false);
      setSaved(name);
    } catch (e) {
      setProblem(e instanceof ReviewActionError ? e.message : m.category.saveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space[2] }}>
      <Text variant="bodyStrong">{m.category.title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
        {names.map((name) => (
          <Chip key={name} label={name} selected={current === name} onPress={() => void pick(name)} />
        ))}
        <Chip label={m.category.more} selected={false} onPress={() => { onLeave?.(); router.push({ pathname: "/category/[id]", params: { id: data.transaction.id } }); }} />
      </View>
      {problem ? (
        <Text variant="caption" color="attention" accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}
