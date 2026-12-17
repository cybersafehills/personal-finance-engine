import { router, Stack } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { Button, Card, EmptyState, Screen, SegmentedControl, SelectField, Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import type { SharedSource } from "@/features/sharing/sharing";
import { importRows, loadImportAccounts, MAX_ROWS, pickStatement, type ImportResult } from "@/features/statement-import/import";
import { PROVIDER_LABEL } from "@/features/wallets/display";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { formatAmount } from "../../../../web/shared/financial";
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
const DATE_ORDERS: [DateOrder, string][] = [["dmy", "Day first"], ["mdy", "Month first"], ["iso", "Year first"]];
const DIRECTIONS: [DirectionStrategy, string][] = [["sign", "Minus means money out"], ["debit_credit", "Separate out and in columns"], ["column", "A column says in or out"], ["all_out", "All money out"], ["all_in", "All money in"]];

const label = (s: SharedSource) => [s.name, PROVIDER_LABEL[s.provider], s.maskedIdentifier].filter(Boolean).join(" · ");

function startingMapping(headers: string[]): ColumnMapping {
  return { date: 0, amount: 0, counterparty: null, externalRef: null, directionStrategy: "sign", directionColumn: null, dateOrder: "dmy", ...guessMapping(headers) };
}

export default function ImportStatement() {
  const { colors } = useTheme();
  const { amountsHidden } = usePrivacy();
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
      `Import ${count(rows.length)} into ${target.name}?`,
      "Check the preview first. The app can't undo an import.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Import", onPress: () => void once(async () => {
          const result = await importRows(target.id, rows);
          if (result.ok) { setDone(result); setFile(null); }
          else setProblem(result.message);
        }) },
      ],
    );

  const frame = (children: React.ReactNode) => (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: "Import a statement", headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">Import a statement</Text>
        <Text color="textMuted">Add past transactions from a CSV file your bank or wallet gave you. Possible duplicates are flagged for you to check.</Text>
      </View>
      {children}
    </Screen>
  );

  if (done) {
    return frame(
      <Card style={styles.gapSmall}>
        <Text variant="title" accessibilityRole="header">Statement imported</Text>
        <Text>Transactions added: {done.created}</Text>
        <Text>Flagged as possible duplicates: {done.flagged}</Text>
        <Text>Skipped (already imported or unreadable): {done.skipped}</Text>
        {done.flagged ? <Text variant="label" color="textMuted">Open a flagged transaction to compare it and decide.</Text> : null}
        <Button label="View transactions" fullWidth onPress={() => router.navigate("/transactions")} />
        <Button label="Import another file" variant="ghost" fullWidth onPress={() => setDone(null)} />
      </Card>,
    );
  }

  if (!data) {
    return frame(error
      ? <EmptyState title={error} action={<Button label="Try again" onPress={refresh} />} />
      : <ActivityIndicator accessibilityLabel="Loading your accounts" color={colors.accent} />);
  }

  if (accounts.length === 0) {
    return frame(<EmptyState title="No franc account yet" description="The app imports into Rwandan franc (RWF) accounts only. Add one under Financial accounts." action={<Button label="Financial accounts" onPress={() => router.push("/accounts")} />} />);
  }

  const totals = (normalized?.rows ?? []).reduce(
    (sum, r) => ({ in: sum.in + (r.direction === "in" ? r.amount_minor : 0), out: sum.out + (r.direction === "out" ? r.amount_minor : 0) }),
    { in: 0, out: 0 },
  );
  const money = (value: number) => (amountsHidden ? "••••••" : formatAmount(BigInt(value), "RWF", false));
  const needsDirectionColumn = file?.mapping.directionStrategy === "column" && file.mapping.directionColumn === null;
  const tooMany = (normalized?.rows.length ?? 0) > MAX_ROWS;

  return frame(
    <>
      <Card style={styles.gap}>
        <Text variant="title" accessibilityRole="header">1. Account</Text>
        <SelectField label="Import into" value={account?.id ?? null} placeholder="Choose an account" onChange={(id) => id && setChosenId(id)} options={accounts.map((s) => ({ value: s.id, label: label(s) }))} />
        {others > 0 ? <Text variant="caption" color="textMuted">Accounts in other currencies can&apos;t be imported here yet.</Text> : null}
      </Card>

      <Card style={styles.gap}>
        <Text variant="title" accessibilityRole="header">2. File</Text>
        {file ? <Text color="textSecondary">{file.name}</Text> : null}
        <Button label={file ? "Choose another file" : "Choose a CSV file"} variant={file ? "secondary" : "primary"} fullWidth loading={busy && !file} disabled={busy} onPress={() => void choose()} />
      </Card>

      {file && normalized ? (
        <>
          <Card style={styles.gap}>
            <Text variant="title" accessibilityRole="header">3. Match the columns</Text>
            <Columns title="Date column" headers={file.parsed.headers} value={file.mapping.date} onChange={(v) => set({ date: v ?? 0 })} />
            <Choices title="Date order" options={DATE_ORDERS} value={file.mapping.dateOrder} onChange={(v) => set({ dateOrder: v })} />
            {file.mapping.directionStrategy === "debit_credit" ? (
              <>
                <Columns title="Money out column" optional headers={file.parsed.headers} value={file.mapping.debitColumn ?? null} onChange={(v) => set({ debitColumn: v })} />
                <Columns title="Money in column" optional headers={file.parsed.headers} value={file.mapping.creditColumn ?? null} onChange={(v) => set({ creditColumn: v })} />
              </>
            ) : <Columns title="Amount column" headers={file.parsed.headers} value={file.mapping.amount} onChange={(v) => set({ amount: v ?? 0 })} />}
            <Columns title="Description column" optional headers={file.parsed.headers} value={file.mapping.counterparty} onChange={(v) => set({ counterparty: v })} />
            <Columns title="Reference column" optional headers={file.parsed.headers} value={file.mapping.externalRef} onChange={(v) => set({ externalRef: v })} />
            <Choices title="Money in or out" options={DIRECTIONS} value={file.mapping.directionStrategy} onChange={(v) => set({ directionStrategy: v })} />
            {file.mapping.directionStrategy === "column" ? <Columns title="In or out column" headers={file.parsed.headers} value={file.mapping.directionColumn} onChange={(v) => set({ directionColumn: v })} /> : null}
          </Card>

          <Card style={styles.gap}>
            <Text variant="title" accessibilityRole="header">4. Check the preview</Text>
            <Text color="textSecondary">{count(normalized.rows.length)} can be imported{normalized.skipped ? ` · ${normalized.skipped} can't be read` : ""}</Text>
            {normalized.rows.length ? <Text variant="bodyStrong">Money in {money(totals.in)} · Money out {money(totals.out)}</Text> : <Text color="attention">No rows could be read. Check the date order and the amount column.</Text>}
            {normalized.rows.slice(0, PREVIEW).map((r, i) => (
              <View key={i}>
                <Text variant="label">{r.counterparty ?? "No description"}</Text>
                <Text variant="caption" color="textMuted">{statementDay(r.occurred_at)} · {r.direction === "out" ? "Money out" : r.direction === "in" ? "Money in" : "Neutral"} · {money(r.amount_minor)}</Text>
              </View>
            ))}
            {normalized.rows.length > PREVIEW ? <Text variant="caption" color="textMuted">…and {normalized.rows.length - PREVIEW} more</Text> : null}
            <Text variant="caption" color="textMuted">Check that money in and out are the right way round, and compare the totals with your statement.</Text>
            {normalized.directionUnknown ? <Text color="attention">No amount has a minus sign or Dr/Cr, so money in can&apos;t be told from money out. Choose another option above.</Text> : null}
            {tooMany ? <Text color="attention">Import at most {MAX_ROWS} rows at a time. Export a shorter period.</Text> : null}
          </Card>
        </>
      ) : null}

      {problem ? <Text color="attention" accessibilityRole="alert">{problem}</Text> : null}
      {file && normalized ? (
        <Button
          label={account ? `Import ${count(normalized.rows.length)}` : "Choose an account first"}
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

const count = (n: number) => `${n} transaction${n === 1 ? "" : "s"}`;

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
  return (
    <SelectField
      label={title}
      value={value === null ? (optional ? NONE : null) : String(value)}
      placeholder="Choose a column"
      onChange={(v) => onChange(v === null || v === NONE ? null : Number(v))}
      options={[...(optional ? [{ value: NONE, label: "None" }] : []), ...headers.map((header, i) => ({ value: String(i), label: header || `Column ${i + 1}` }))]}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  gap: { gap: space[3] },
  gapSmall: { gap: space[2] },
});
