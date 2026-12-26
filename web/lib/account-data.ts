import "server-only";

import { allRows } from "./all-rows";

import { getUserForRequest } from "./mobile-api";
import { mobileAccessToken } from "./mobile-session-context";
import { supabaseSession } from "./supabase-session-server";

// Self-serve "give me all my data" export (master prompt §94, audit F12).
// A read-only bundle of the data the signed-in user owns or authored,
// assembled through the ordinary RLS-scoped session client - it can only
// ever return rows the caller was already allowed to see. Never
// plan-gated (assessment §7).
//
// Transactions are capped: an export is a convenience, not a bulk data
// pipeline (that is what /integrations/exports is for). The cap is
// recorded in the bundle so a truncated export is never silently partial.

const TRANSACTION_CAP = 10_000;

export type AccountDataExport = {
  exportedAt: string;
  /** 3 adds private referral history, service favourites and directory suggestions.
   *  4 adds the person's own support requests and the customer-visible thread
   *  (never staff-internal notes). 5 adds free days earned by inviting. */
  schemaVersion: 6;
  profile: Record<string, unknown> | null;
  onboardingPersonalization: unknown;
  workspaces: unknown[];
  financialSources: unknown[];
  accounts: unknown[];
  transactions: unknown[];
  transactionsTruncatedAt: number | null;
  categorizationRules: unknown[];
  budgets: unknown[];
  goals: unknown[];
  /** People/merchants resolved from transactions, with the identifiers used. */
  counterparties: unknown[];
  counterpartyIdentifiers: unknown[];
  /** Balances the user stated manually (provider-reported ones live on transactions). */
  balanceObservations: unknown[];
  /** Payment requests the user created, plus their history. The secret link
   *  token is never stored, so it cannot (and must not) appear here. */
  paymentRequests: unknown[];
  paymentRequestEvents: unknown[];
  /** Payments the user prepared for other people's requests, with their
   *  profile-photo sharing choice and any revocation. */
  paymentRequestPayments: unknown[];
  referralCodes: unknown[];
  referralAttributions: unknown[];
  referralEvents: unknown[];
  referralRewards: unknown[];
  serviceFavourites: unknown[];
  serviceRequests: unknown[];
  supportRequests: unknown[];
  supportMessages: unknown[];
  phoneNumbers: unknown[];
  /** The numbers of the person's own bank accounts. */
  bankAccountNumbers: unknown[];
};

// Explicit columns, never "*": the payment_requests table holds a token digest
// that has no value to the user and must not leave the database.
const PAYMENT_REQUEST_COLUMNS =
  "id, workspace_id, amount_minor, currency, destination_type, destination_value, recipient_display, reference, expires_at, status, matched_transaction_id, cancelled_at, paid_marked_at, paid_marked_note, created_at";

export async function assembleAccountDataExport(): Promise<
  AccountDataExport | null
> {
  const supabase = await supabaseSession();
  const {
    data: { user },
  } = await getUserForRequest(supabase.auth, mobileAccessToken());
  if (!user) return null;

  const [
    profile,
    onboardingPersonalization,
    memberships,
    sources,
    accounts,
    transactions,
    rules,
    budgets,
    goals,
    counterparties,
    counterpartyIdentifiers,
    balanceObservations,
    paymentRequests,
    paymentRequestPayments,
    referralCodes,
    referralAttributions,
    referralEvents,
    referralRewards,
    serviceFavourites,
    serviceRequests,
    supportExport,
    phoneNumbers,
    bankAccountNumbers,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("onboarding_personalization").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("workspace_memberships")
      .select("workspace_id, role, status, joined_at, workspaces(name, kind)")
      .eq("user_id", user.id),
    supabase
      .from("financial_sources")
      .select("*")
      .eq("owner_user_id", user.id),
    supabase.from("accounts").select("*"),
    // Read by id, then ordered: the export keeps the newest TRANSACTION_CAP.
    allRows<Record<string, unknown> & { id: string; occurred_at: string }>((after) =>
      supabase.from("transactions").select("*").gt("id", after).order("id").limit(1000)
    ),
    allRows((after) =>
      supabase.from("categorization_policies").select("*").gt("id", after).order("id").limit(1000)
    ),
    supabase.from("budgets").select("*"),
    supabase.from("financial_goals").select("*"),
    allRows((after) =>
      supabase.from("counterparties").select("*").gt("id", after).order("id").limit(1000)
    ),
    allRows((after) =>
      supabase.from("counterparty_identifiers").select("*").gt("id", after).order("id").limit(1000)
    ),
    allRows((after) =>
      supabase.from("balance_observations").select("*").gt("id", after).order("id").limit(1000)
    ),
    allRows<Record<string, unknown> & { id: string }>((after) =>
      supabase
        .from("payment_requests")
        .select(PAYMENT_REQUEST_COLUMNS)
        .eq("created_by", user.id)
        .gt("id", after)
        .order("id")
        .limit(1000)
    ),
    supabase
      .from("payment_request_payers")
      .select("payment_intent_id, share_photo, chosen_at, revoked_at, created_at")
      .eq("payer_user_id", user.id),
    supabase.from("referral_codes").select("id, campaign_id, code, created_at"),
    supabase.from("referral_attributions").select("id, campaign_id, status, reward_status, created_at, updated_at"),
    supabase.from("referral_events").select("id, attribution_id, event_type, created_at"),
    supabase.from("referral_rewards").select("id, campaign_id, kind, milestone_friends, plan, days, status, starts_at, ends_at, created_at"),
    supabase.from("service_favourites").select("service_code_id, sort_position, created_at").eq("user_id", user.id),
    supabase.from("directory_suggestions").select("id, suggestion_type, body, status, created_at").eq("suggester_user_id", user.id),
    // The database function returns only this person's requests and the
    // customer-visible messages. Missing (not yet migrated) reads as empty.
    supabase.rpc("support_export_my_data"),
    // Own rows only. Missing (not yet migrated) reads as empty.
    supabase.from("user_phone_numbers").select("msisdn, is_primary, verified_at, created_at"),
    // Own rows only, as above.
    supabase.from("wallet_account_numbers").select("account_id, account_number, updated_at"),
  ]);
  const support = (supportExport.data ?? {}) as { requests?: unknown[]; messages?: unknown[] };

  // In groups: every id at once would overflow the request URL.
  const requestEvents: unknown[] = [];
  for (let start = 0; start < paymentRequests.length; start += 100) {
    const ids = paymentRequests.slice(start, start + 100).map((r) => r.id);
    requestEvents.push(
      ...await allRows((after) =>
        supabase
          .from("payment_request_events")
          .select("id, payment_request_id, event_type, created_at, metadata")
          .in("payment_request_id", ids)
          .gt("id", after)
          .order("id")
          .limit(1000)
      ),
    );
  }

  const txnRows = transactions
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .slice(0, TRANSACTION_CAP);

  return {
    onboardingPersonalization: onboardingPersonalization.data,
    exportedAt: new Date().toISOString(),
    schemaVersion: 6,
    profile: (profile.data as Record<string, unknown> | null) ?? null,
    workspaces: memberships.data ?? [],
    financialSources: sources.data ?? [],
    accounts: accounts.data ?? [],
    transactions: txnRows,
    transactionsTruncatedAt: transactions.length > TRANSACTION_CAP
      ? TRANSACTION_CAP
      : null,
    categorizationRules: rules,
    budgets: budgets.data ?? [],
    goals: goals.data ?? [],
    counterparties: counterparties,
    counterpartyIdentifiers: counterpartyIdentifiers,
    balanceObservations: balanceObservations,
    paymentRequests,
    paymentRequestEvents: requestEvents,
    paymentRequestPayments: paymentRequestPayments.data ?? [],
    referralCodes: referralCodes.data ?? [],
    referralAttributions: referralAttributions.data ?? [],
    referralEvents: referralEvents.data ?? [],
    referralRewards: referralRewards.data ?? [],
    serviceFavourites: serviceFavourites.data ?? [],
    serviceRequests: serviceRequests.data ?? [],
    supportRequests: support.requests ?? [],
    supportMessages: support.messages ?? [],
    phoneNumbers: phoneNumbers.data ?? [],
    bankAccountNumbers: bankAccountNumbers.data ?? [],
  };
}
