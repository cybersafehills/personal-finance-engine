import { isOneLedger3FlagEnabled } from "./oneledger3-flags";
import "server-only";

import { billingAppleEnabled } from "./billing/config";
import { isFinancialStatementsEnabled } from "./financial-statements";
import { isBillsEnabled } from "./bills/gate";
import { isRecurringPaymentsEnabled } from "./recurring/gate";
import { isBusinessSurfacesEnabled } from "./experience-mode/gate";
import { isIntelligenceEnabled } from "./intelligence/insights";
import { isDeveloperApiEnabled, isIntegrationsEnabled } from "./integrations/gate";
import {
  isAssistedPayEnabled,
  isPayServicesEnabled,
  isPaySplitsEnabled,
  isScanToPayEnabled,
  isTrustedRecipientsEnabled,
  isUssdDirectoryEnabled,
} from "./pay/gate";
import { isSpacesEnabled } from "./spaces/gate";
import { isAppExperienceEnabled } from "./app-experience/gate";
import { isPaymentRequestsEnabledForWorkspace } from "./payment-requests/owner";
import { isLenderSummaryEnabled } from "./lender-summary-flag";
import { isAiAssessmentEnabled } from "./ai/assessment-flag";
import { isCreditsEnabled } from "./credits/server";

// Which optional surfaces are switched on for the caller's workspace, so the
// mobile app can show a feature only when it will actually work (GET
// /api/mobile/config). These are the web's own gate functions - the flags live
// in server env, which the app cannot read - so a screen never drifts from what
// the server will accept. Booleans only: no env values, allowlists or ids.

export type MobileConfig = {
  /** Fold placements. On unless MOBILE_FOLD_ENABLED is "false"; the app has no
   *  over-the-air updates, so this is how to hide Fold without a release. */
  fold: boolean;
  wallets: boolean;
  people: boolean;
  insightsCenter: boolean;
  pay: boolean;
  assistedPay: boolean;
  ussdDirectory: boolean;
  /** The server prepares airtime and electricity payments and keeps meters.
   *  An app talking to an older server falls back to the USSD directory. */
  utilityPayments: boolean;
  /** The server prepares payments from saved utility ID numbers (water, internet,
   *  TV, electricity). Without it the app opens the dialer itself. */
  servicePayments: boolean;
  /** Mobile numbers can be verified by text message (/api/mobile/phones). */
  phoneVerification: boolean;
  scanToPay: boolean;
  /** "Save On": a payment sent as several transfers. */
  paySplits: boolean;
  trustedRecipients: boolean;
  paymentRequests: boolean;
  referrals: boolean;
  /** In-app support (Help & support). Dark unless SUPPORT_ENABLED=true. */
  support: boolean;
  statements: boolean;
  insights: boolean;
  bills: boolean;
  /** Recurring payments and income. Dark unless RECURRING_PAYMENTS_ENABLED=true. */
  recurring: boolean;
  spaces: boolean;
  integrations: boolean;
  developer: boolean;
  businessSurfaces: boolean;
  /** App Store subscriptions. The app shows no plan or price unless this is true. */
  subscriptions: boolean;
  /** App Experience (Classic / Express). Dark unless APP_EXPERIENCE_ENABLED=true. */
  appExperience: boolean;
  /** Lender summary (paid, credits only). Dark unless LENDER_SUMMARY_ENABLED=true. */
  lenderSummary: boolean;
  /** On-demand AI assessment (paid, credits only). Dark unless AI_ASSESSMENT_ENABLED=true. */
  aiAssessment: boolean;
  /** OneLedger Credits (balance, history, Buy credits). Dark unless CREDITS_ENABLED=true. */
  credits: boolean;
};

export function mobileConfig(workspaceId: string | null, phoneVerification = false): MobileConfig {
  return {
    fold: process.env.MOBILE_FOLD_ENABLED !== "false",
    wallets: isOneLedger3FlagEnabled(process.env, "BALANCE_PROVENANCE", workspaceId),
    people: isOneLedger3FlagEnabled(process.env, "COUNTERPARTIES", workspaceId),
    insightsCenter: isOneLedger3FlagEnabled(process.env, "INSIGHTS_CENTER", workspaceId),
    pay: isPayServicesEnabled(workspaceId),
    assistedPay: isAssistedPayEnabled(workspaceId),
    ussdDirectory: isUssdDirectoryEnabled(workspaceId),
    utilityPayments: process.env.UTILITY_FIXED_CODES_ENABLED === "true" && isAssistedPayEnabled(workspaceId),
    servicePayments: isAssistedPayEnabled(workspaceId),
    phoneVerification,
    scanToPay: isScanToPayEnabled(workspaceId),
    paySplits: isPaySplitsEnabled(workspaceId),
    trustedRecipients: isTrustedRecipientsEnabled(workspaceId),
    paymentRequests: isPaymentRequestsEnabledForWorkspace(
      {
        PAYMENT_REQUESTS_ENABLED: process.env.PAYMENT_REQUESTS_ENABLED,
        PAYMENT_REQUESTS_WORKSPACE_ALLOWLIST: process.env.PAYMENT_REQUESTS_WORKSPACE_ALLOWLIST,
      },
      workspaceId,
    ),
    referrals: process.env.REFERRALS_ENABLED === "true",
    support: process.env.SUPPORT_ENABLED === "true",
    statements: isFinancialStatementsEnabled(),
    insights: isIntelligenceEnabled(workspaceId),
    bills: isBillsEnabled(workspaceId),
    recurring: isRecurringPaymentsEnabled(workspaceId),
    spaces: isSpacesEnabled(workspaceId),
    integrations: isIntegrationsEnabled(workspaceId),
    developer: isDeveloperApiEnabled(workspaceId),
    businessSurfaces: isBusinessSurfacesEnabled(workspaceId),
    // Selling needs both the switch and the certificate that verifies a payment.
    subscriptions: billingAppleEnabled() && Boolean(process.env.APPLE_ROOT_CA_PEM),
    appExperience: isAppExperienceEnabled(workspaceId),
    lenderSummary: isLenderSummaryEnabled(),
    aiAssessment: isAiAssessmentEnabled(),
    credits: isCreditsEnabled(),
  };
}
