import type { MoreGates } from "./navigation";
import {
  isBusinessSurfacesEnabled,
  resolveExperienceMode,
} from "./experience-mode/gate";
import { isBillsEnabled } from "./bills/gate";
import { isCounterpartiesEnabledFor } from "./counterparties/directory";
import { isFinancialStatementsEnabled } from "./financial-statements";
import { isIntegrationsEnabled } from "./integrations/gate";
import { isIntelligenceEnabled } from "./intelligence/insights";
import { isOneLedger3FlagEnabled } from "./oneledger3-flags";
import { isPaymentRequestsEnabledForWorkspace } from "./payment-requests/owner";
import {
  isAssistedPayEnabled,
  isPayServicesEnabled,
  isPaymentTemplatesEnabled,
  isPaySplitsEnabled,
  isScanToPayEnabled,
  isUssdDirectoryEnabled,
} from "./pay/gate";
import { isRecurringPaymentsEnabled } from "./recurring/gate";
import { isCreditsEnabled } from "./credits/server";
import { supportEnabled } from "./support/model";

// One answer to "what is switched on for this person in this Space", shared by
// the shell's More panel and the guides, so neither lists a page the other
// hides. It only decides what is listed: every page and action re-checks its
// own flag on the server.
export function moreGates(
  signedIn: boolean,
  workspaceId: string | null,
  workspaces: Parameters<typeof resolveExperienceMode>[1],
): MoreGates {
  const payEnabled = signedIn && isPayServicesEnabled(workspaceId);
  const flag = (name: Parameters<typeof isOneLedger3FlagEnabled>[1]) =>
    isOneLedger3FlagEnabled(process.env, name, workspaceId);
  return {
    // Derived from the active Space's kind - never an authorization check.
    experienceMode: resolveExperienceMode(workspaceId, workspaces),
    // Business-only surfaces stay dark until their rollout flag is on.
    businessSurfacesEnabled: signedIn && isBusinessSurfacesEnabled(workspaceId),
    payEnabled,
    assistedPayEnabled: payEnabled && isAssistedPayEnabled(workspaceId),
    scanToPayEnabled: payEnabled && isScanToPayEnabled(workspaceId),
    paymentRequestsEnabled: signedIn &&
      isPaymentRequestsEnabledForWorkspace(
        {
          PAYMENT_REQUESTS_ENABLED: process.env.PAYMENT_REQUESTS_ENABLED,
          PAYMENT_REQUESTS_WORKSPACE_ALLOWLIST:
            process.env.PAYMENT_REQUESTS_WORKSPACE_ALLOWLIST,
        },
        workspaceId,
      ),
    counterpartiesEnabled: signedIn &&
      isCounterpartiesEnabledFor(process.env, workspaceId),
    integrationsEnabled: signedIn && isIntegrationsEnabled(workspaceId),
    walletsEnabled: signedIn && flag("BALANCE_PROVENANCE"),
    insightsEnabled: signedIn && flag("INSIGHTS_CENTER"),
    forecastEnabled: signedIn && isIntelligenceEnabled(workspaceId),
    // Lives under Pay & Services, so that gate must cover the Space too.
    feeCalculatorEnabled: payEnabled && flag("FEE_CALCULATOR"),
    paySplitsEnabled: signedIn && isPaySplitsEnabled(workspaceId),
    recurringEnabled: signedIn && isRecurringPaymentsEnabled(workspaceId),
    statementsEnabled: signedIn && isFinancialStatementsEnabled(),
    billsEnabled: signedIn && isBillsEnabled(workspaceId),
    ussdDirectoryEnabled: signedIn && isUssdDirectoryEnabled(workspaceId),
    paymentTemplatesEnabled: signedIn && isPaymentTemplatesEnabled(workspaceId),
    referralsEnabled: signedIn && process.env.REFERRALS_ENABLED === "true",
    creditsEnabled: signedIn && isCreditsEnabled(),
    supportEnabled: signedIn && supportEnabled(process.env.SUPPORT_ENABLED),
  };
}
