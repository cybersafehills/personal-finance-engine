// Labels and CSV for the pre-launch waitlist (pure, unit-tested). Values come
// from marketing/src/data/waitlist.ts; LAUNCH_AT matches marketing/src/config.ts.

export const LAUNCH_AT = "2026-12-28T18:00:00+02:00";

export const HEARD_FROM: Record<string, string> = {
  website: "Our website",
  instagram: "Instagram",
  x: "X (Twitter)",
  threads: "Threads",
  whatsapp: "WhatsApp",
  friend: "A friend",
  other: "Somewhere else",
};
export const MAIN_GOAL: Record<string, string> = {
  one_view: "All money in one view",
  spending: "See where it goes",
  fees: "Pay less in fees",
  savings: "Budgets and savings goals",
  get_paid: "Get paid with a link",
};
export const PHONE: Record<string, string> = {
  iphone: "iPhone",
  android: "Android",
  other: "Something else",
};

export type WaitlistExportRow = {
  email: string;
  heard_from: string;
  main_goal: string;
  phone: string;
  campaign: string | null;
  created_at: string;
};

export function daysToLaunch(now: Date = new Date()): number {
  // Whole days, the same figure the website countdown shows.
  return Math.max(0, Math.floor((Date.parse(LAUNCH_AT) - now.getTime()) / 86_400_000));
}

// Quote every cell, and neutralise values a spreadsheet would run as a formula
// (an address such as "=cmd@x.com" is accepted by the form).
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function waitlistCsv(rows: WaitlistExportRow[]): string {
  const head = ["email", "heard_from", "wants_first", "phone", "link_tag", "joined_at_utc"];
  const lines = rows.map((r) =>
    [
      r.email,
      HEARD_FROM[r.heard_from] ?? r.heard_from,
      MAIN_GOAL[r.main_goal] ?? r.main_goal,
      PHONE[r.phone] ?? r.phone,
      r.campaign ?? "",
      new Date(r.created_at).toISOString(),
    ].map(cell).join(","),
  );
  return [head.join(","), ...lines].join("\r\n") + "\r\n";
}
