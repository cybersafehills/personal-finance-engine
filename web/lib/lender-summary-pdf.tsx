import "server-only";
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatStatementAmount, formatStatementSignedAmount } from "./statement-document";
import { formatStatementDayLabel } from "./statement-period";
import type { LenderFigures } from "./lender-summary-math";

// The lender summary PDF. Like statement-pdf.tsx it performs NO calculation: every figure comes
// straight from the stored `figures` (lib/lender-summary-math.ts computed them when the summary
// was charged for). Counterparty names are rendered as <Text> nodes only, so they can never inject
// anything. Same brand palette as the statement PDF.

const BRAND_NAVY = "#07143a";
const BRAND_BLUE = "#0050f4";
const BRAND_BLUE_TINT = "#eef3ff";

const styles = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 54, paddingHorizontal: 36, fontSize: 9, fontFamily: "Helvetica", color: "#111111" },
  topAccent: { position: "absolute", top: 0, left: 0, right: 0, height: 5, backgroundColor: BRAND_NAVY },
  brand: { fontSize: 11, color: BRAND_NAVY, fontWeight: 700, marginBottom: 2 },
  title: { fontSize: 18, fontWeight: 700, marginBottom: 2, color: BRAND_NAVY },
  subtitle: { fontSize: 9, color: "#666666", marginBottom: 10 },
  notice: { fontSize: 8.5, color: BRAND_NAVY, backgroundColor: BRAND_BLUE_TINT, padding: 6, marginBottom: 8, lineHeight: 1.4 },
  sectionTitle: {
    fontSize: 10, fontWeight: 700, marginTop: 14, marginBottom: 5, paddingBottom: 3, textTransform: "uppercase",
    letterSpacing: 0.5, color: BRAND_NAVY, borderBottomWidth: 1.5, borderBottomColor: BRAND_BLUE,
  },
  infoRow: { flexDirection: "row", paddingVertical: 1.5 },
  infoLabel: { width: 150, color: "#666666" },
  infoValue: { flex: 1 },
  summaryRow: {
    flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5, paddingHorizontal: 4,
    borderBottomWidth: 0.5, borderBottomColor: "#e5e5e5",
  },
  muted: { color: "#666666" },
  bold: { fontWeight: 700 },
  headerRow: { flexDirection: "row", backgroundColor: BRAND_NAVY, color: "#ffffff", paddingVertical: 4, paddingHorizontal: 4, fontSize: 8, fontWeight: 700 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e4e9f2", paddingVertical: 2.5, paddingHorizontal: 4, fontSize: 8 },
  rowAlt: { backgroundColor: BRAND_BLUE_TINT },
  rowTotal: { fontWeight: 700, borderTopWidth: 1, borderTopColor: BRAND_NAVY },
  cellName: { flex: 1, paddingRight: 4 },
  cellNum: { width: 100, textAlign: "right" },
  cellSmall: { width: 80, textAlign: "right" },
  footnote: { fontSize: 7.5, color: "#555555", marginTop: 3, lineHeight: 1.4 },
  footer: {
    position: "absolute", bottom: 24, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between",
    fontSize: 7, color: "#8b93a6", borderTopWidth: 1, borderTopColor: BRAND_BLUE, paddingTop: 5,
  },
});

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function Line({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={bold ? styles.bold : undefined}>{value}</Text>
    </View>
  );
}

function LenderSummaryDocument({ f }: { f: LenderFigures }) {
  const money = (minor: number) => formatStatementAmount(minor, f.currency);
  const signed = (minor: number) => formatStatementSignedAmount(minor, f.currency);
  const balance = (minor: number | null) => (minor === null ? "Not available" : signed(minor));
  const generated = new Date(f.generatedAt).toISOString().slice(0, 16).replace("T", " ") + " UTC";

  return (
    <Document title={`OneLedger lender summary ${f.periodLabel}`} author="OneLedger">
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.topAccent} fixed />
        <Text style={styles.brand}>OneLedger</Text>
        <Text style={styles.title}>Lender summary</Text>
        <Text style={styles.subtitle}>{f.periodLabel}</Text>

        <Text style={styles.notice}>
          This summary is built from the transactions recorded in OneLedger. It is not a bank statement
          and not an audited document.
        </Text>

        <Info label="Space" value={f.spaceName} />
        <Info label="Period" value={`${f.months} whole months: ${f.periodLabel}`} />
        <Info label="Generated" value={generated} />
        <Info label="Currency" value={f.currency} />
        <Info label="Transactions counted" value={String(f.transactionCount)} />

        <Text style={styles.sectionTitle}>Monthly averages</Text>
        <Line label="Average monthly income" value={money(f.averages.incomeMinor)} />
        <Line label="Average monthly spending" value={money(f.averages.spendingMinor)} />
        <Line label="Average monthly net cash flow" value={signed(f.averages.netMinor)} bold />

        <Text style={styles.sectionTitle}>Balances</Text>
        <Line label={`Opening balance (${formatStatementDayLabel(f.periodStart)})`} value={balance(f.openingBalanceMinor)} />
        <Line label={`Closing balance (${formatStatementDayLabel(f.periodEnd)})`} value={balance(f.closingBalanceMinor)} />

        <Text style={styles.sectionTitle}>Month by month</Text>
        <View style={styles.headerRow}>
          <Text style={styles.cellName}>Month</Text>
          <Text style={styles.cellNum}>Income</Text>
          <Text style={styles.cellNum}>Spending</Text>
          <Text style={styles.cellNum}>Net</Text>
        </View>
        {f.monthly.map((m, i) => (
          <View key={m.month} style={i % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row} wrap={false}>
            <Text style={styles.cellName}>{m.label}</Text>
            <Text style={styles.cellNum}>{money(m.incomeMinor)}</Text>
            <Text style={styles.cellNum}>{money(m.spendingMinor)}</Text>
            <Text style={styles.cellNum}>{signed(m.netMinor)}</Text>
          </View>
        ))}
        <View style={[styles.row, styles.rowTotal]} wrap={false}>
          <Text style={styles.cellName}>Total</Text>
          <Text style={styles.cellNum}>{money(f.totals.incomeMinor)}</Text>
          <Text style={styles.cellNum}>{money(f.totals.spendingMinor)}</Text>
          <Text style={styles.cellNum}>{signed(f.totals.netMinor)}</Text>
        </View>

        <Text style={styles.sectionTitle}>Regular income sources</Text>
        {f.regularIncome.length === 0
          ? <Text>No income source was received in at least {f.regularIncomeThreshold} of the {f.months} months.</Text>
          : (
            <>
              <View style={styles.headerRow}>
                <Text style={styles.cellName}>Source</Text>
                <Text style={styles.cellSmall}>Months received</Text>
                <Text style={styles.cellNum}>Average per month</Text>
              </View>
              {f.regularIncome.map((s, i) => (
                <View key={`${s.name}-${i}`} style={i % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row} wrap={false}>
                  <Text style={styles.cellName}>{s.name}</Text>
                  <Text style={styles.cellSmall}>{`${s.monthsPresent} of ${f.months}`}</Text>
                  <Text style={styles.cellNum}>{money(s.averageMonthlyMinor)}</Text>
                </View>
              ))}
            </>
          )}

        <Text style={styles.sectionTitle}>Notes</Text>
        <Text style={styles.footnote}>{f.rules.source}</Text>
        <Text style={styles.footnote}>{f.rules.definitions}</Text>
        <Text style={styles.footnote}>
          {f.rules.transfers}
          {f.excludedTransferCount > 0 ? ` ${f.excludedTransferCount} such transactions were left out.` : ""}
        </Text>
        <Text style={styles.footnote}>{f.rules.averages}</Text>
        <Text style={styles.footnote}>{f.rules.regularIncome}</Text>
        <Text style={styles.footnote}>{f.rules.balances}</Text>
        {f.excludedCurrencies.length > 0 && (
          <Text style={styles.footnote}>
            Only {f.currency} is counted. Transactions in other currencies are left out of every figure:{" "}
            {f.excludedCurrencies.map((c) => `${c.currency} (${c.transactionCount})`).join(", ")}.
          </Text>
        )}

        <View style={styles.footer} fixed>
          <Text>OneLedger lender summary · {f.spaceName}</Text>
          <Text>Generated {generated}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderLenderSummaryPdf(figures: LenderFigures): Promise<Buffer> {
  return await renderToBuffer(<LenderSummaryDocument f={figures} />);
}
