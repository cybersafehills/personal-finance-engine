export type MerchantPoster = { merchantCode: string; name: string };

/**
 * What a poster photo gave us. `printed` is a full *182*8*1*code# line; `boxes`
 * is a separate row of digits, where OCR can drop a handwritten one, so the
 * person is asked to count them. `unreadable` is an MTN poster whose code must
 * be typed from the photo; `foreign` is another country's MoMoPay.
 */
export type PosterReading =
  | { status: "found"; source: "printed" | "boxes"; poster: MerchantPoster }
  | { status: "unreadable"; name: string }
  | { status: "foreign" }
  | { status: "none" };

const MERCHANT_PREFIX = String.raw`\*\s*182\s*\*\s*8\s*\*\s*1\s*\*`;
const CODE_LABEL = /^(?:merchant\s+code|momo\s*pay(?:\s+code)?|kode|code)\s*[:.]?\s*(?=\d)/i;

// OCR is a suggestion, never a verified recipient. Do not guess that an O is a
// zero, pick between two codes, or take digits from a longer instruction.
// Keep leading zeros intact.
export function readMerchantPoster(text: string): PosterReading {
  const normalized = text.slice(0, 12_000).normalize("NFKC").replace(/\r/g, "");
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const name = merchantName(lines);
  const mtn = /mo\s?mo|\bmtn\b/i.test(normalized);
  const notRead: PosterReading = mtn ? { status: "unreadable", name } : { status: "none" };

  const printed = printedCodes(normalized, lines);
  if (printed.length === 1) return { status: "found", source: "printed", poster: { merchantCode: printed[0], name } };
  if (printed.length > 1) return notRead;

  // *165*3# is MTN Uganda's MoMoPay. Its codes mean nothing here: dialled in
  // Rwanda, the same digits could pay a different merchant.
  if (/\*\s*165\s*\*/.test(normalized)) return { status: "foreign" };

  // A merchant line that has digits but was refused above must not be replaced
  // by some other number on the poster.
  if (new RegExp(`${MERCHANT_PREFIX}[^\\n]*\\d`).test(normalized)) return notRead;

  // Posters such as "Kanda *182*3# kode" print the code apart from the USSD
  // line. Only trust that on a poster that is clearly MTN and clearly Rwandan.
  const rwandan = /\*\s*182\s*[*#]|\b(?:kanda|ishyura|umucuruzi|kode|mafaranga|wishyuzwa)\b/i.test(normalized);
  if (!mtn || !rwandan || /airtel/i.test(normalized)) return notRead;
  const rows = lines
    .map((line) => line.replace(CODE_LABEL, ""))
    .filter((line) => /^[\d\s|]+$/.test(line) && /\d/.test(line))
    .map((line) => line.replace(/\D/g, ""));
  // A second row of digits may be the rest of this code, so do not choose.
  const distinct = [...new Set(rows)];
  if (distinct.length !== 1 || !/^\d{5,8}$/.test(distinct[0])) return notRead;
  return { status: "found", source: "boxes", poster: { merchantCode: distinct[0], name } };
}

function printedCodes(normalized: string, lines: string[]): string[] {
  const codes = [...normalized.matchAll(new RegExp(`${MERCHANT_PREFIX}\\s*([\\d\\s]{3,40})#`, "g"))]
    .map((m) => m[1].replace(/\s/g, ""));
  // Vision can omit the separately printed '#'. In that case require the
  // entire line to be a merchant prefix followed only by digits (inline or
  // on the next line). Never take a substring of a longer payment instruction.
  for (let i = 0; i < lines.length; i++) {
    const prefix = lines[i].match(new RegExp(`^(?:Kanda\\s+)?${MERCHANT_PREFIX}\\s*(.*)$`, "i"));
    if (!prefix) continue;
    const digits = (prefix[1] || lines[i + 1] || "").match(/^([\d \t]{3,40})\s*#?$/);
    if (digits) codes.push(digits[1].replace(/\s/g, ""));
  }
  return [...new Set(codes.filter((c) => /^\d{3,12}$/.test(c)))];
}

function merchantName(lines: string[]): string {
  const label = /^(?:izina\s+ry['’]?\s*umucuruzi|merchant\s+name)\s*:?\s*(.*)$/i;
  const index = lines.findIndex((line) => label.test(line));
  const candidate = index < 0 ? "" : (lines[index].match(label)?.[1] || lines[index + 1] || "");
  return /kanda|\*|#|momo|ishyura/i.test(candidate) ? "" : candidate.slice(0, 100);
}

export function posterPrefill(params: { type?: string; merchantCode?: string; merchantName?: string }): MerchantPoster {
  if (params.type !== "pay_merchant" || typeof params.merchantCode !== "string" || !/^\d{3,12}$/.test(params.merchantCode)) {
    return { merchantCode: "", name: "" };
  }
  return { merchantCode: params.merchantCode, name: typeof params.merchantName === "string" ? params.merchantName.slice(0, 100) : "" };
}
