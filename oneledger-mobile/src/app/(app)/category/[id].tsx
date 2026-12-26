import { useMessages } from "@/i18n/messages";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";

import { Button, Card, EmptyState, Screen, SkeletonBlock, SkeletonRows, Text, TextField } from "@/components/ds";
import {
  filterCategoryOptions,
  newCategoryCandidate,
  normalizeCategoryName,
} from "@/features/categories/options";
import { getCategoryOptions } from "@/features/categories/queries";
import { SeePlans } from "@/features/plan/ActionProblem";
import { correctCategory, ReviewActionError } from "@/features/review/actions";
import { displayName } from "@/features/transactions/display";
import { getTransactionById } from "@/features/transactions/queries";
import { useQuery } from "@/hooks/useQuery";
import { useOffline } from "@/offline/offline-context";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

const MAX_SHOWN = 40;

// Pick (or type) a category for one transaction. Mirrors the web's
// "Correct category": the choice becomes a manual decision, and optionally a
// rule so future payments to the same merchant file themselves.
export default function CategoryPicker() {
  const styles = useStyles();
  const { colors } = useTheme();
  const msg = useMessages();
  const t = msg.activity.categories;
  const { id } = useLocalSearchParams<{ id: string }>();
  const loadTransaction = useCallback(() => getTransactionById(id), [id]);
  const loadOptions = useCallback(() => getCategoryOptions(), []);
  const { data: transaction, loading, error, refresh } = useQuery(loadTransaction, { cacheKey: `txn:${id}` });
  const { data: options } = useQuery(loadOptions, { cacheKey: "category-options" });

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [saveAsRule, setSaveAsRule] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [ruleFailed, setRuleFailed] = useState(false);
  const [planFull, setPlanFull] = useState<string | null>(null);
  const offline = useOffline().status.kind === "offline";


  if (!transaction) {
    return (
      <Screen>
        {loading ? (
          <View testID="category-skeleton" style={{ gap: space[3] }}>
            <SkeletonBlock height={96} radius={radii.card} />
            <SkeletonRows count={6} rowHeight={52} label={msg.activity.loadingPlain} />
          </View>
        ) : (
          <EmptyState
            variant="setup"
            title={error ?? msg.activity.detail.notAvailable}
            action={error ? <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} /> : undefined}
          />
        )}
      </Screen>
    );
  }

  const all = options ?? [];
  const shown = filterCategoryOptions(all, query).slice(0, MAX_SHOWN);
  const candidate = newCategoryCandidate(all, query);
  const counterparty = transaction.counterparty_name?.trim() || null;

  async function save() {
    if (!selected || !transaction) return;
    setSaving(true);
    setSaveError(null);
    try {
      // Re-picking the category the row already has keeps its subcategory.
      const sameCategory =
        transaction.category !== null &&
        transaction.category.toLowerCase() === selected.toLowerCase();
      const result = await correctCategory(
        transaction.id,
        selected,
        sameCategory ? transaction.subcategory : null,
        saveAsRule && !!counterparty,
      );
      if (result.ruleSaved === false) {
        setRuleFailed(true);
        setPlanFull(result.planFull ?? null);
      } else {
        router.back();
      }
    } catch (e) {
      setSaveError(e instanceof ReviewActionError ? e.message : msg.activity.inbox.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  if (ruleFailed) {
    return (
      <Screen>
        <EmptyState
          title={t.setTo(msg.activity.categoryName(selected ?? ""))}
          description={offline
            ? t.offlineRule
            : planFull ?? t.ruleFailed}
          action={<>{planFull ? <SeePlans /> : null}<Button label={msg.common.done} variant={planFull ? "ghost" : "primary"} onPress={() => router.back()} /></>}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ gap: space[1] }}>
        <Text variant="heading">{t.choose}</Text>
        <Text variant="label" color="textMuted" numberOfLines={1}>
          {displayName(transaction)}
          {transaction.category ? t.now(msg.activity.categoryName(transaction.category)) : t.uncategorizedNow}
        </Text>
      </View>

      <TextField
        label={t.searchLabel}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="sentences"
        autoCorrect={false}
        returnKeyType="search"
      />

      <Card style={{ padding: 0, overflow: "hidden" }}>
        {candidate ? (
          <Option
            label={t.create(candidate)}
            selected={selected === candidate}
            onPress={() => setSelected(candidate)}
          />
        ) : null}
        {shown.map((name) => (
          <Option
            key={name}
            label={msg.activity.categoryName(name)}
            selected={selected === name}
            onPress={() => setSelected(name)}
          />
        ))}
        {!candidate && shown.length === 0 ? (
          <Text variant="label" color="textMuted" style={{ padding: space[3] }}>
            {options ? t.noMatch : msg.common.loading}
          </Text>
        ) : null}
      </Card>

      {counterparty ? (
        <View style={styles.ruleRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{t.remember(counterparty)}</Text>
            <Text variant="caption" color="textMuted">
              {t.rememberHelp}
            </Text>
          </View>
          <Switch
            value={saveAsRule}
            onValueChange={setSaveAsRule}
            trackColor={{ true: colors.accentSolid }}
            accessibilityLabel={t.rememberLabel(counterparty)}
          />
        </View>
      ) : null}

      {saveError ? (
        <Text variant="label" color="attention" accessibilityLiveRegion="polite">
          {saveError}
        </Text>
      ) : null}

      <Button
        label={selected ? t.saveAs(msg.activity.categoryName(normalizeCategoryName(selected))) : t.choose}
        fullWidth
        disabled={!selected}
        loading={saving}
        onPress={save}
      />
    </Screen>
  );
}

function Option({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress(): void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.background }]}
    >
      <Text variant={selected ? "bodyStrong" : "body"} style={{ flex: 1 }}>
        {label}
      </Text>
      {selected ? (
        <Text variant="bodyStrong" color="accent" accessibilityElementsHidden>
          ✓
        </Text>
      ) : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  option: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
}));
