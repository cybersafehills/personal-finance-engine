// Pure validation for the public waitlist endpoint (app/api/waitlist). The
// allowed values mirror marketing/src/data/waitlist.ts and the CHECK
// constraints in 20270205000000_launch_waitlist.sql.

const HEARD_FROM = ["website", "instagram", "x", "threads", "whatsapp", "friend", "other"];
const MAIN_GOAL = ["one_view", "spending", "fees", "savings", "get_paid"];
const PHONE = ["iphone", "android", "other"];
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const DEFAULT_ORIGINS = ["https://www.oneledger.me", "https://oneledger.me"];

export type WaitlistSignup = {
  email: string;
  heardFrom: string;
  mainGoal: string;
  phone: string;
  campaign: string | null;
};

export type WaitlistParse =
  | { kind: "ok"; signup: WaitlistSignup }
  /** Honeypot filled: answer as if it worked, store nothing. */
  | { kind: "bot" }
  | { kind: "invalid"; field: "email" | "heard_from" | "main_goal" | "phone" | "body" };

const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";

export function parseWaitlist(raw: string): WaitlistParse {
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { kind: "invalid", field: "body" };
    }
    body = parsed;
  } catch {
    return { kind: "invalid", field: "body" };
  }
  if (text(body.fax_number)) return { kind: "bot" };

  const email = text(body.email).toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return { kind: "invalid", field: "email" };
  const heardFrom = text(body.heard_from);
  if (!HEARD_FROM.includes(heardFrom)) return { kind: "invalid", field: "heard_from" };
  const mainGoal = text(body.main_goal);
  if (!MAIN_GOAL.includes(mainGoal)) return { kind: "invalid", field: "main_goal" };
  const phone = text(body.phone);
  if (!PHONE.includes(phone)) return { kind: "invalid", field: "phone" };

  // A link tag is a convenience: drop a malformed one rather than refuse.
  const tag = text(body.campaign).toLowerCase();
  const campaign = /^[a-z0-9_-]{1,40}$/.test(tag) ? tag : null;
  return { kind: "ok", signup: { email, heardFrom, mainGoal, phone, campaign } };
}

/** The marketing origins that may post here; `extra` is a comma list for previews. */
export function allowedWaitlistOrigin(origin: string | null, extra: string | undefined): string | null {
  if (!origin) return null;
  const more = (extra ?? "").split(",").map((v) => v.trim().replace(/\/+$/, "")).filter(Boolean);
  return [...DEFAULT_ORIGINS, ...more].includes(origin) ? origin : null;
}
