import { router, Stack } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { Button, Card, EmptyState, Screen, SegmentedControl, SelectField, Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import type { SharedSource } from "@/features/sharing/sharing";
import { importRows, loadImportAccounts, MAX_ROWS, pickStatement, type ImportResult } from "@/features/statement-import/import";
import { PROVIDER_LABEL } from "@/features/wallets/display";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { amountText } from "@/features/bills/server-words";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import type { ParsedCsv } from "../../../../web/shared/csv";
import {
  guessMapping,
  normalizeStatementRows,
  statementDay,
  type ColumnMapping,
  type DateOrder,
  type DirectionStrategy,
  type NormalizedStatementRow,
} from "../../../../web/shared/statement-import";

const PREVIEW = 8;
const DATE_ORDERS: DateOrder[] = ["dmy", "mdy", "iso"];
const DIRECTIONS: DirectionStrategy[] = ["sign", "debit_credit", "column", "all_out", "all_in"];

const label = (s: SharedSource) => [s.name, PROVIDER_LABEL[s.provider], s.maskedIdentifier].filter(Boolean).join(" · ");

function startingMapping(headers: string[]): ColumnMapping {
  return { date: 0, amount: 0, counterparty: null, externalRef: null, directionStrategy: "sign", directionColumn: null, dateOrder: "dmy", ...guessMapping(headers) };
}

export default function ImportStatement() {
  const { colors } = useTheme();
  const { amountsHidden } = usePrivacy();
  const m = useMessages();
  const words = m.planning.importStatement;
  const load = useCallback(() => loadImportAccounts(), []);
  const { data, error, refresh } = useQuery(load);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; parsed: ParsedCsv; mapping: ColumnMapping } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<Extract<ImportResult, { ok: true }> | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  // The shared file reader rounds amounts to whole units, which is right only
  // for francs: other currencies would be saved 100 times too small.
  const accounts = (data ?? []).filter((s) => s.currency === "RWF");
  const others = (data?.length ?? 0) - accounts.length;
  // Only pre-select when there is nothing to get wrong.
  const account = accounts.find((s) => s.id === chosenId) ?? (accounts.length === 1 ? accounts[0] : null);
  const normalized = useMemo(() => (file ? normalizeStatementRows(file.parsed.rows, file.mapping) : null), [file]);

  async function once(run: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    try { await run(); }
    finally { working.current = false; setBusy(false); }
  }

  const choose = () => once(async () => {
    const result = await pickStatement();
    if (result.kind === "cancelled") return;
    if (result.kind === "problem") { setFile(null); setProblem(result.message); return; }
    setFile({ name: result.name, parsed: result.parsed, mapping: startingMapping(result.parsed.headers) });
  });

  const set = (patch: Partial<ColumnMapping>) => setFile((f) => (f ? { ...f, mapping: { ...f.mapping, ...patch } } : f));

  const confirm = (target: SharedSource, rows: NormalizedStatementRow[]) =>
    Alert.alert(
      words.confirmTitle(words.count(rows.length), target.name),
      words.confirmBody,
      [
        { text: m.common.cancel, style: "cancel" },
        { text: words.import, onPress: () => void once(async () => {
          const result = await importRows(target.id, rows);
          if (result.ok) { setDone(result); setFile(null); }
          else setProblem(result.message);
        }) },
      ],
    );

  const frame = (children: React.ReactNode) => (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: words.title, headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">{words.title}</Text>
        <Text color="textMuted">{words.intro}</Text>
      </View>
      {children}
    </Screen>
  );

  if (done) {
    return frame(
      <Card style={styles.gapSmall}>
        <Text variant="title" accessibilityRole="header">{words.done}</Text>
        <Text>{words.added(done.created)}</Text>
        <Text>{words.flagged(done.flagged)}</Text>
        <Text>{words.skipped(done.skipped)}</Text>
        {done.flagged ? <Text variant="label" color="textMuted">{words.flaggedHint}</Text> : null}
        <Button label={words.viewTransactions} fullWidth onPress={() => router.navigate("/transactions")} />
        <Button label={words.another} variant="ghost" fullWidth onPress={() => setDone(null)} />
      </Card>,
    );
  }

  if (!data) {
    return frame(error
      ? <EmptyState title={m.planning.loadFailed} action={<Button label={m.common.tryAgain} onPress={refresh} />} />
      : <ActivityIndicator accessibilityLabel={m.planning.loadingAccounts} color={colors.accent} />);
  }

  if (accounts.length === 0) {
    return frame(<EmptyState title={words.noFrancTitle} description={words.noFrancDescription} action={<Button label={words.financialAccounts} onPress={() => router.push("/accounts")} />} />);
  }

  const totals = (normalized?.rows ?? []).reduce(
    (sum, r) => ({ in: sum.in + (r.direction === "in" ? r.amount_minor : 0), out: sum.out + (r.direction === "out" ? r.amount_minor : 0) }),
    { in: 0, out: 0 },
  );
  const money = (value: number) => (amountsHidden ? "••••••" : amountText(BigInt(value), "RWF"));
  const needsDirectionColumn = file?.mapping.directionStrategy === "column" && file.mapping.directionColumn === null;
  const tooMany = (normalized?.rows.length ?? 0) > MAX_ROWS;

  return frame(
    <>
      <Card style={styles.gap}>
        <Text variant="title" accessibilityRole="header">{words.stepAccount}</Text>
        <SelectField label={words.importInto} value={account?.id ?? null} placeholder={words.chooseAccount} onChange={(id) => id && setChosenId(id)} options={accounts.map((s) => ({ value: s.id, label: label(s) }))} />
        {others > 0 ? <Text variant="caption" color="textMuted">{words.otherCurrencies}</Text> : null}
      </Card>

      <Card style={styles.gap}>
        <Text variant="title" accessibilityRole="header">{words.stepFile}</Text>
        {file ? <Text color="textSecondary">{file.name}</Text> : null}
        <Button label={file ? words.chooseAnother : words.chooseCsv} variant={file ? "secondary" : "primary"} fullWidth loading={busy && !file} disabled={busy} onPress={() => void choose()} />
      </Card>

      {file && normalized ? (
        <>
          <Card style={styles.gap}>
            <Text variant="title" accessibilityRole="header">{words.stepColumns}</Text>
            <Columns title={words.dateColumn} headers={file.parsed.headers} value={file.mapping.date} onChange={(v) => set({ date: v ?? 0 })} />
            <Choices title={words.dateOrder} options={DATE_ORDERS.map((v) => [v, words.dateOrders[v]])} value={file.mapping.dateOrder} onChange={(v) => set({ dateOrder: v })} />
            {file.mapping.directionStrategy === "debit_credit" ? (
              <>
                <Columns title={words.moneyOutColumn} optional headers={file.parsed.headers} value={file.mapping.debitColumn ?? null} onChange={(v) => set({ debitColumn: v })} />
                <Columns title={words.moneyInColumn} optional headers={file.parsed.headers} value={file.mapping.creditColumn ?? null} onChange={(v) => set({ creditColumn: v })} />
              </>
            ) : <Columns title={words.amountColumn} headers={file.parsed.headers} value={file.mapping.amount} onChange={(v) => set({ amount: v ?? 0 })} />}
            <Columns title={words.descriptionColumn} optional headers={file.parsed.headers} value={file.mapping.counterparty} onChange={(v) => set({ counterparty: v })} />
            <Columns title={words.referenceColumn} optional headers={file.parsed.headers} value={file.mapping.externalRef} onChange={(v) => set({ externalRef: v })} />
            <Choices title={words.direction} options={DIRECTIONS.map((v) => [v, words.directions[v]])} value={file.mapping.directionStrategy} onChange={(v) => set({ directionStrategy: v })} />
            {file.mapping.directionStrategy === "column" ? <Columns title={words.directionColumn} headers={file.parsed.headers} value={file.mapping.directionColumn} onChange={(v) => set({ directionColumn: v })} /> : null}
          </Card>

          <Card style={styles.gap}>
            <Text variant="title" accessibilityRole="header">{words.stepPreview}</Text>
            <Text color="textSecondary">{words.canImport(words.count(normalized.rows.length), normalized.skipped)}</Text>
            {normalized.rows.length ? <Text variant="bodyStrong">{words.totals(money(totals.in), money(totals.out))}</Text> : <Text color="attention">{words.noRows}</Text>}
            {normalized.rows.slice(0, PREVIEW).map((r, i) => (
              <View key={i}>
                <Text variant="label">{r.counterparty ?? words.noDescription}</Text>
                <Text variant="caption" color="textMuted">{statementDay(r.occurred_at)} · {r.direction === "out" ? words.moneyOut : r.direction === "in" ? words.moneyIn : words.neutral} · {money(r.amount_minor)}</Text>
              </View>
            ))}
            {normalized.rows.length > PREVIEW ? <Text variant="caption" color="textMuted">{words.andMore(normalized.rows.length - PREVIEW)}</Text> : null}
            <Text variant="caption" color="textMuted">{words.checkDirection}</Text>
            {normalized.directionUnknown ? <Text color="attention">{words.directionUnknown}</Text> : null}
            {tooMany ? <Text color="attention">{words.tooMany(MAX_ROWS)}</Text> : null}
          </Card>
        </>
      ) : null}

      {problem ? <Text color="attention" accessibilityRole="alert">{problem}</Text> : null}
      {file && normalized ? (
        <Button
          label={account ? words.importCount(words.count(normalized.rows.length)) : words.chooseFirst}
          fullWidth
          loading={busy}
          disabled={!account || normalized.rows.length === 0 || tooMany || needsDirectionColumn || normalized.directionUnknown}
          onPress={() => { if (account) confirm(account, normalized.rows); }}
        />
      ) : null}
    </>,
  );
}

const NONE = "none";

function Choices<T extends string>({ title, options, value, onChange }: { title: string; options: [T, string][]; value: T; onChange(v: T): void }) {
  return (
    <View style={styles.gapSmall}>
      {/* Up to three short answers share one row; longer lists open a picker. */}
      {options.length <= 3 ? (
        <>
          <Text variant="label" color="textSecondary">{title}</Text>
          <SegmentedControl label={title} value={value} onChange={onChange} options={options.map(([v, text]) => ({ value: v, label: text }))} />
        </>
      ) : (
        <SelectField label={title} value={value} searchable={false} onChange={(v) => v && onChange(v as T)} options={options.map(([v, text]) => ({ value: v, label: text }))} />
      )}
    </View>
  );
}

function Columns({ title, headers, value, optional = false, onChange }: { title: string; headers: string[]; value: number | null; optional?: boolean; onChange(v: number | null): void }) {
  const words = useMessages().planning.importStatement;
  return (
    <SelectField
      label={title}
      value={value === null ? (optional ? NONE : null) : String(value)}
      placeholder={words.chooseColumn}
      onChange={(v) => onChange(v === null || v === NONE ? null : Number(v))}
      options={[...(optional ? [{ value: NONE, label: words.none }] : []), ...headers.map((header, i) => ({ value: String(i), label: header || words.column(i + 1) }))]}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  gap: { gap: space[3] },
  gapSmall: { gap: space[2] },
});
