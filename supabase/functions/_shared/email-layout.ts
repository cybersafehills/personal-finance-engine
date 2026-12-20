// GENERATED from web/lib/email/layout.ts by scripts/build-email-templates.ts. Do not edit.
// The one OneLedger email layout. Every email, from the sign-up code to the daily
// report, is built here so they look like one product. Pure (no framework imports):
// `deno test` covers it, and scripts/build-email-templates.ts renders the Supabase Auth
// templates from it.
//
// Written for mail clients, not browsers: nested tables, inline styles, a
// "bulletproof" button, PNG images on a first-party https host, and a preheader. A small
// <style> block only adds phone sizing; the inline styles stand alone.
//
// The look is the marketing site's (marketing/DESIGN.md): a white canvas, near-black ink
// and buttons, gray secondary text, hairlines and big rounded shapes. Olive and lime stay
// small accents. It is light only on purpose: one look in every client, no dark variant.

export const BRAND = {
  olive: "#384717",
  lime: "#bed742",
  page: "#ffffff",
  ink: "#121212",
  muted: "#636363",
  line: "#e3e3e3",
  pale: "#f5f5f5",
  urgent: "#c2610c",
  amber: "#7a4f08",
  amberSoft: "#fdf3d9",
} as const;

/**
 * Where email pictures are served from. www.oneledger.me is the marketing site and does
 * not serve /brand, so the pictures come from the app's own host.
 */
export const EMAIL_ASSET_ORIGIN = "https://app.oneledger.me";

const FONT =
  "'Geist',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "'SF Mono',ui-monospace,Menlo,Consolas,monospace";

/** Escapes text that came from a person (a workspace name, an email address). */
export function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type Block =
  /** A paragraph. `html` is trusted markup (already escaped where it holds user text). */
  | { type: "p"; html: string }
  /** The one-time code, big and easy to copy. */
  | { type: "code"; code: string; hint?: string }
  /** The main button. */
  | { type: "button"; label: string; href: string; tone?: "ink" | "urgent" }
  /** A quiet line under a button or code. */
  | { type: "small"; html: string }
  /** A highlighted note. `warn` is for security notices. */
  | { type: "note"; html: string; warn?: boolean }
  /** Label and value rows, for a report. */
  | { type: "rows"; rows: { label: string; value: string; strong?: boolean }[] }
  /** A titled bullet list. */
  | { type: "list"; title: string; items: string[] }
  /** A decorative picture. Only where the brand rules allow. */
  | { type: "image"; src: string; width: number; height: number; alt?: string };

export type EmailOptions = {
  /** The line mail apps show beside the subject. Hidden in the body. */
  preheader: string;
  heading: string;
  blocks: Block[];
  /** Why this email was sent, in the footer. */
  reason: string;
  /** https origin the images live on, no trailing slash. */
  assetBase: string;
  /** Fold beside the heading. Only for emails the brand rules allow (see lib/brand/fold.ts). */
  mascot?: { src: string; width: number; height: number };
  /** Override, for a preview that has to inline the logo. */
  logoSrc?: string;
  /** Where the footer's "OneLedger" link goes. */
  homeUrl?: string;
  /** The language of the words, for the lang attribute and the footer line. */
  lang?: "en" | "fr";
};

const LOGO_PATH = "/brand/oneledger/email/v2/logo.png";

// Many mail apps hold pictures back until the reader allows them. The logo's name then
// stands in for it, so these styles draw that name as a wordmark, not small link text.
const LOGO_FALLBACK_STYLE =
  `font:700 22px/31px ${FONT};letter-spacing:-.02em;color:${BRAND.ink};text-decoration:none;`;

const paragraph = (html: string) =>
  `<tr><td style="padding:0 0 18px;font:400 16px/1.6 ${FONT};color:${BRAND.ink};">${html}</td></tr>`;

function button(label: string, href: string, tone: "ink" | "urgent"): string {
  const bg = tone === "urgent" ? BRAND.urgent : BRAND.ink;
  return `<tr><td style="padding:6px 0 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${bg}" style="border-radius:999px;background:${bg};"><a href="${href}" style="display:inline-block;padding:16px 32px;font:600 16px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:999px;">${
    esc(label)
  }</a></td></tr></table></td></tr>`;
}

function codeBlock(code: string, hint?: string): string {
  return `<tr><td style="padding:2px 0 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${BRAND.pale}" style="background:${BRAND.pale};border-radius:20px;padding:26px 12px;"><div class="codeText" style="font:700 36px/1.1 ${MONO};letter-spacing:9px;color:${BRAND.ink};">${code}</div>${
    hint
      ? `<div style="padding-top:12px;font:400 13px/1.45 ${FONT};color:${BRAND.muted};">${hint}</div>`
      : ""
  }</td></tr></table></td></tr>`;
}

function note(html: string, warn: boolean): string {
  const bg = warn ? BRAND.amberSoft : BRAND.pale;
  const color = warn ? BRAND.amber : BRAND.muted;
  return `<tr><td style="padding:0 0 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${bg}" style="background:${bg};border-radius:16px;padding:16px 18px;font:400 14px/1.55 ${FONT};color:${color};">${html}</td></tr></table></td></tr>`;
}

function rows(
  items: { label: string; value: string; strong?: boolean }[],
): string {
  const body = items
    .map((r) =>
      `<tr><td style="padding:13px 0;border-bottom:1px solid ${BRAND.line};font:400 15px/1.3 ${FONT};color:${BRAND.muted};">${r.label}</td><td align="right" style="padding:13px 0;border-bottom:1px solid ${BRAND.line};font:${
        r.strong ? 600 : 400
      } 15px/1.3 ${FONT};color:${BRAND.ink};">${r.value}</td></tr>`
    )
    .join("");
  return `<tr><td style="padding:0 0 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${body}</table></td></tr>`;
}

function list(title: string, items: string[]): string {
  if (items.length === 0) return "";
  const li = items
    .map((i) =>
      `<tr><td width="18" valign="top" style="padding:3px 0;font:400 15px/1.5 ${FONT};color:${BRAND.olive};">&bull;</td><td style="padding:3px 0;font:400 15px/1.5 ${FONT};color:${BRAND.ink};">${i}</td></tr>`
    )
    .join("");
  return `<tr><td style="padding:4px 0 8px;font:600 12px/1.3 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${BRAND.muted};">${
    esc(title)
  }</td></tr><tr><td style="padding:0 0 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${li}</table></td></tr>`;
}

function renderBlock(b: Block): string {
  switch (b.type) {
    case "p":
      return paragraph(b.html);
    case "code":
      return codeBlock(b.code, b.hint);
    case "button":
      return button(b.label, b.href, b.tone ?? "ink");
    case "small":
      return `<tr><td style="padding:0 0 16px;font:400 14px/1.5 ${FONT};color:${BRAND.muted};">${b.html}</td></tr>`;
    case "note":
      return note(b.html, !!b.warn);
    case "rows":
      return rows(b.rows);
    case "list":
      return list(b.title, b.items);
    case "image":
      return `<tr><td style="padding:0 0 12px;"><img src="${b.src}" width="${b.width}" height="${b.height}" alt="${
        esc(b.alt ?? "")
      }" style="display:block;border:0;"></td></tr>`;
  }
}

const HEADING_STYLE =
  `font:700 32px/1.15 ${FONT};letter-spacing:-.02em;color:${BRAND.ink};`;

/** The heading, with Fold at its right when the brand rules allow it for this email. */
function headingRow(o: EmailOptions): string {
  const heading = esc(o.heading);
  if (!o.mascot) {
    return `<tr><td class="h1" style="padding:0 0 18px;${HEADING_STYLE}">${heading}</td></tr>`;
  }
  const m = o.mascot;
  return `<tr><td style="padding:0 0 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="h1" valign="middle" style="${HEADING_STYLE}">${heading}</td><td width="${
    m.width + 14
  }" align="right" valign="middle" style="padding-left:14px;"><img src="${m.src}" width="${m.width}" height="${m.height}" alt="" style="display:block;border:0;"></td></tr></table></td></tr>`;
}

const TAGLINE = {
  en: "Your money, in one clear ledger.",
  fr: "Votre argent, dans un seul registre clair.",
};

/** The whole email as one HTML document. */
export function renderEmail(o: EmailOptions): string {
  const logo = o.logoSrc ?? `${o.assetBase}${LOGO_PATH}`;
  const home = o.homeUrl ?? o.assetBase;
  const blocks = o.blocks.map(renderBlock).join("\n        ");
  const preheader = `${esc(o.preheader)}${"&nbsp;&zwnj;".repeat(40)}`;
  return `<!doctype html>
<html lang="${o.lang ?? "en"}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(o.heading)}</title>
<style>
  :root{color-scheme:light only;supported-color-schemes:light only}
  body{margin:0;padding:0;-webkit-text-size-adjust:100%}
  @media (max-width:600px){.shell{padding:16px 10px!important}.inner{padding:26px 20px 22px!important}.h1{font-size:26px!important}.codeText{font-size:29px!important;letter-spacing:5px!important}}
</style>
</head>
<body style="margin:0;padding:0;background:${BRAND.page};" bgcolor="${BRAND.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.page}" style="background:${BRAND.page};"><tr><td align="center" class="shell" style="padding:32px 14px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td style="padding:0 4px 22px;" align="left">
      <a href="${
    esc(home)
  }" style="${LOGO_FALLBACK_STYLE}"><img src="${logo}" width="150" height="31" alt="OneLedger" style="display:block;border:0;${LOGO_FALLBACK_STYLE}"></a>
    </td></tr>
    <tr><td class="inner" bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${BRAND.line};border-radius:28px;padding:38px 36px 30px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        ${headingRow(o)}
        ${blocks}
      </table>
    </td></tr>
    <tr><td style="padding:22px 10px 6px;font:400 12px/1.7 ${FONT};color:${BRAND.muted};" align="center">
      ${o.reason}<br>
      <a href="${
    esc(home)
  }" style="color:${BRAND.ink};text-decoration:underline;">OneLedger</a> &middot; ${
    TAGLINE[o.lang ?? "en"]
  }
    </td></tr>
  </table>
</td></tr></table>
</body>
</html>`;
}

/** A plain-text version of the same content, for the clients and filters that want one. */
export function renderText(
  heading: string,
  blocks: Block[],
  reason: string,
): string {
  const strip = (h: string) =>
    h
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gi, "$2 ($1)")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  const out: string[] = [heading, ""];
  for (const b of blocks) {
    if (b.type === "p" || b.type === "small" || b.type === "note") {
      out.push(strip(b.html), "");
    } else if (b.type === "code") out.push(b.code, "");
    else if (b.type === "button") out.push(`${b.label}: ${b.href}`, "");
    else if (b.type === "rows") {
      out.push(
        ...b.rows.map((r) => `${strip(r.label)}: ${strip(r.value)}`),
        "",
      );
    } else if (b.type === "list" && b.items.length) {
      out.push(
        b.title,
        ...b.items.map((i) => `- ${strip(i)}`),
        "",
      );
    }
  }
  out.push(strip(reason));
  return out.join("\n");
}
