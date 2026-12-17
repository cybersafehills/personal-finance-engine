import {
  getMyFinancialSources,
  getSourceIngestEmails,
} from "../../../../lib/queries";
import { supabaseSession } from "../../../../lib/supabase-session-server";
import { PageHeader } from "../../../../components/PageHeader";
import { EmptyState } from "../../../../components/EmptyState";
import { StatementImportFlow } from "../../../../components/StatementImportFlow";
import { EmailIngestPanel } from "../../../../components/EmailIngestPanel";
import { isPdfStatementImportEnabled } from "../../../../lib/pdf-statement";
import { isEmailStatementIngestEnabled } from "../../../../lib/email-ingest";

export const dynamic = "force-dynamic";

const PROVIDER_LABELS: Record<string, string> = {
  mtn_momo: "MTN MoMo",
  airtel_money: "Airtel Money",
  bank: "Bank",
  card: "Card",
  cash: "Cash",
  statement: "Imported statement",
  other: "Other",
};

export default async function ImportStatementPage() {
  // The account made during setup has no source yet; imports need one.
  const { error: prepareError } = await (await supabaseSession()).rpc("prepare_personal_import_accounts");
  if (prepareError) console.error("prepare_personal_import_accounts failed:", prepareError.message);
  const sources = await getMyFinancialSources();
  const pdfEnabled = isPdfStatementImportEnabled();
  const emailEnabled = isEmailStatementIngestEnabled();
  const ingestAddresses = emailEnabled ? await getSourceIngestEmails() : {};
  const options = sources.map((s) => ({
    id: s.id,
    label: `${PROVIDER_LABELS[s.provider] ?? s.provider} · ${s.displayName}${
      s.maskedIdentifier ? ` · ${s.maskedIdentifier}` : ""
    }`,
  }));

  return (
    <div>
      <PageHeader
        title="Import a statement"
        subtitle={pdfEnabled
          ? "Upload a CSV or PDF export from your bank or wallet. Lines that already exist in OneLedger are flagged for review, not duplicated."
          : "Upload a CSV export from your bank or wallet. Lines that already exist in OneLedger are flagged for review, not duplicated."}
        backHref="/settings/sources"
      />

      {options.length === 0
        ? (
          <EmptyState
            title={prepareError ? "Your accounts couldn't load" : "No accounts yet"}
            description={prepareError
              ? "Please refresh the page to try again."
              : "Add an account under Settings → Accounts first, then come back to import its statement."}
          />
        )
        : (
          <>
            <StatementImportFlow sources={options} pdfEnabled={pdfEnabled} />
            {emailEnabled && (
              <EmailIngestPanel
                sources={options}
                addresses={ingestAddresses}
              />
            )}
          </>
        )}
    </div>
  );
}
