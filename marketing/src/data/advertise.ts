// Advertising on OneLedger: where ads can appear and the banner sizes. Keep in
// step with platform/lib/console/creatives.ts and the partner_placements table.
// No prices, audience numbers or partner names here: pricing is sent on request.

export const AD_PLACES = [
  ["Home", "Below the balance and recent activity."],
  ["Send money", "While paying a person, or a merchant."],
  ["Transactions", "In the list of recent activity."],
  ["Plan", "Beside budgets and savings goals."],
  ["More", "In the menu of tools and settings."],
] as const;

export const AD_SIZES = [
  { name: "Wide", width: 1284, height: 600 },
  { name: "Square", width: 800, height: 800 },
  { name: "Slim bar", width: 1200, height: 188 },
  { name: "Tall", width: 1000, height: 1250 },
  { name: "Offer image", width: 1600, height: 900 },
] as const;

// Values must match web/lib/partners/enquiry.ts.
export const ADVERTISER_KINDS = [
  ["brand", "A business or brand"],
  ["agency", "An agency"],
  ["organization", "An organisation or NGO"],
  ["financial_provider", "A bank, lender or insurer"],
] as const;
