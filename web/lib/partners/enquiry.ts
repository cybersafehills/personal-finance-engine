// Pure validation for the public "advertise with us" endpoint
// (app/api/partner-enquiries). Allowed values mirror the CHECK constraints in
// 20270405000000_partner_self_service.sql.

export const ENQUIRY_KINDS = ["brand", "agency", "organization", "financial_provider"] as const;
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const PHONE = /^[0-9+() .-]{6,30}$/;

export type EnquirySource = "oneledger" | "cybersafehills";
const ORIGINS: Record<string, EnquirySource> = {
  "https://www.oneledger.me": "oneledger",
  "https://oneledger.me": "oneledger",
  "https://www.cybersafehills.com": "cybersafehills",
  "https://cybersafehills.com": "cybersafehills",
};

/** Which of our sites a request came from; `extra` is a comma list for previews. */
export function enquirySource(origin: string | null, extra?: string): EnquirySource | null {
  if (!origin) return null;
  if (ORIGINS[origin]) return ORIGINS[origin];
  const more = (extra ?? "").split(",").map((v) => v.trim().replace(/\/+$/, "")).filter(Boolean);
  return more.includes(origin) ? "oneledger" : null;
}

export type Enquiry = {
  company: string;
  contactName: string;
  email: string;
  phone: string | null;
  website: string | null;
  kind: (typeof ENQUIRY_KINDS)[number];
  wantsPricing: boolean;
  message: string | null;
};
export type EnquiryField = "company" | "contact_name" | "email" | "phone" | "website" | "kind" | "message" | "body";
export type EnquiryParse =
  | { kind: "ok"; enquiry: Enquiry }
  /** Honeypot filled: answer as if it worked, store nothing. */
  | { kind: "bot" }
  | { kind: "invalid"; field: EnquiryField };

const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
/** One line only: these are shown in lists and an email subject. */
const line = (value: unknown): string => text(value).replace(/\s+/g, " ");

export function parseEnquiry(raw: string): EnquiryParse {
  const invalid = (field: EnquiryField): EnquiryParse => ({ kind: "invalid", field });
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid("body");
    body = parsed;
  } catch {
    return invalid("body");
  }
  if (text(body.fax_number)) return { kind: "bot" };

  const company = line(body.company);
  if (company.length < 2 || company.length > 120) return invalid("company");
  const contactName = line(body.contact_name);
  if (contactName.length < 2 || contactName.length > 120) return invalid("contact_name");
  const email = text(body.email).toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return invalid("email");
  const phone = line(body.phone);
  if (phone && !PHONE.test(phone)) return invalid("phone");
  const website = line(body.website);
  if (website.length > 300) return invalid("website");
  const kind = ENQUIRY_KINDS.find((k) => k === body.kind);
  if (!kind) return invalid("kind");
  const message = text(body.message);
  if (message.length > 1500) return invalid("message");

  return {
    kind: "ok",
    enquiry: {
      company, contactName, email, kind,
      phone: phone || null,
      website: website || null,
      wantsPricing: body.wants_pricing === true || body.wants_pricing === "yes",
      message: message || null,
    },
  };
}
