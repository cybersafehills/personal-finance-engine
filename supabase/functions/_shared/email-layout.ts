// GENERATED from web/lib/email/layout.ts by scripts/build-email-templates.ts. Do not edit.
// The one OneLedger email layout. Every email, from the sign-up code to the daily
// report, is built here so they look like one product. Pure (no framework imports):
// `deno test` covers it, and scripts/build-email-templates.ts renders the Supabase Auth
// templates from it.
//
// Written for mail clients, not browsers: nested tables, inline styles, a
// "bulletproof" button, PNG images on a first-party https host, and a preheader. A
// <style> block adds dark mode and phone sizing for the clients that read it (Apple
// Mail, Gmail app); the inline styles stand alone for the ones that do not.

export const BRAND = {
  olive: "#384717",
  oliveDark: "#232d0e",
  lime: "#bed742",
  oliveSoft: "#eef2dc",
  page: "#f3efe6",
  card: "#ffffff",
  ink: "#1d2410",
  muted: "#667057",
  line: "#e5e0d2",
  amber: "#92620a",
  amberSoft: "#fdf3d9",
} as const;

/**
 * Where email pictures are served from. www.oneledger.me is the marketing site and does
 * not serve /brand, so the pictures come from the app's own host.
 */
export const EMAIL_ASSET_ORIGIN = "https://app.oneledger.me";

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "'SF Mono',ui-monospace,Menlo,Consolas,monospace";

/** Escapes text that came from a person (a workspace name, an email address). */
export function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(
    />/g,
    "&gt;",
  ).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export type Block =
  /** A paragraph. `html` is trusted markup (already escaped where it holds user text). */
  | { type: "p"; html: string }
  /** The one-time code, big and easy to copy. */
  | { type: "code"; code: string; hint?: string }
  /** The main button. */
  | { type: "button"; label: string; href: string; tone?: "olive" | "urgent" }
  /** A quiet line under a button: "Or paste this link". */
  | { type: "small"; html: string }
  /** A highlighted note. `warn` is for security notices. */
  | { type: "note"; html: string; warn?: boolean }
  /** Label and value rows, for a report. */
  | { type: "rows"; rows: { label: string; value: string; strong?: boolean }[] }
  /** A titled bullet list. */
  | { type: "list"; title: string; items: string[] }
  /** A decorative picture at the top of the card. Only where the brand rules allow. */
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
  /** Overrides, for a preview that has to inline the logos. */
  logoSrc?: string;
  logoReverseSrc?: string;
  /** Where the footer's "OneLedger" link goes. */
  homeUrl?: string;
};

const LOGO_PATH = "/brand/oneledger/email/v1/logo.png";
const LOGO_REVERSE_PATH = "/brand/oneledger/email/v1/logo-reverse.png";

const p = (html: string) =>
  `<tr><td style="padding:0 0 16px;font:400 16px/1.55 ${FONT};color:${BRAND.ink};" class="ink">${html}</td></tr>`;

function button(label: string, href: string, tone: "olive" | "urgent"): string {
  const bg = tone === "urgent" ? "#c2610c" : BRAND.olive;
  return `<tr><td style="padding:8px 0 20px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${bg}" style="border-radius:999px;background:${bg};"><a href="${href}" style="display:inline-block;padding:15px 30px;font:600 16px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:999px;" class="btn">${
    esc(label)
  }</a></td></tr></table></td></tr>`;
}

function codeBlock(code: string, hint?: string): string {
  return `<tr><td style="padding:4px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${BRAND.oliveSoft}" style="background:${BRAND.oliveSoft};border-radius:16px;padding:22px 12px;" class="codebox"><div style="font:700 34px/1.1 ${MONO};letter-spacing:8px;color:${BRAND.olive};" class="codeText">${code}</div>${
    hint
      ? `<div style="padding-top:10px;font:400 13px/1.4 ${FONT};color:${BRAND.muted};" class="muted">${hint}</div>`
      : ""
  }</td></tr></table></td></tr>`;
}

function note(html: string, warn: boolean): string {
  const bg = warn ? BRAND.amberSoft : BRAND.oliveSoft;
  const bar = warn ? "#c2610c" : BRAND.lime;
  return `<tr><td style="padding:0 0 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="4" bgcolor="${bar}" style="background:${bar};border-radius:4px;font-size:0;line-height:0;">&nbsp;</td><td bgcolor="${bg}" style="background:${bg};border-radius:0 12px 12px 0;padding:14px 16px;font:400 14px/1.5 ${FONT};color:${BRAND.ink};" class="${
    warn ? "warnbox" : "notebox"
  }">${html}</td></tr></table></td></tr>`;
}

function rows(
  items: { label: string; value: string; strong?: boolean }[],
): string {
  const body = items.map((r) =>
    `<tr><td style="padding:11px 0;border-bottom:1px solid ${BRAND.line};font:400 15px/1.3 ${FONT};color:${BRAND.muted};" class="muted rule">${r.label}</td><td align="right" style="padding:11px 0;border-bottom:1px solid ${BRAND.line};font:${
      r.strong ? 600 : 400
    } 15px/1.3 ${FONT};color:${BRAND.ink};" class="ink rule">${r.value}</td></tr>`
  ).join("");
  return `<tr><td style="padding:0 0 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${body}</table></td></tr>`;
}

function list(title: string, items: string[]): string {
  if (items.length === 0) return "";
  const li = items.map((i) =>
    `<tr><td width="18" valign="top" style="padding:3px 0;font:400 15px/1.5 ${FONT};color:${BRAND.olive};" class="olive">&bull;</td><td style="padding:3px 0;font:400 15px/1.5 ${FONT};color:${BRAND.ink};" class="ink">${i}</td></tr>`
  ).join("");
  return `<tr><td style="padding:4px 0 6px;font:600 12px/1.3 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${BRAND.muted};" class="muted">${
    esc(title)
  }</td></tr><tr><td style="padding:0 0 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${li}</table></td></tr>`;
}

function renderBlock(b: Block): string {
  switch (b.type) {
    case "p":
      return p(b.html);
    case "code":
      return codeBlock(b.code, b.hint);
    case "button":
      return button(b.label, b.href, b.tone ?? "olive");
    case "small":
      return `<tr><td style="padding:0 0 16px;font:400 13px/1.5 ${FONT};color:${BRAND.muted};" class="muted">${b.html}</td></tr>`;
    case "note":
      return note(b.html, !!b.warn);
    case "rows":
      return rows(b.rows);
    case "list":
      return list(b.title, b.items);
    case "image":
      return `<tr><td style="padding:0 0 10px;"><img src="${b.src}" width="${b.width}" height="${b.height}" alt="${
        esc(b.alt ?? "")
      }" style="display:block;border:0;"></td></tr>`;
  }
}

const HEADING_STYLE =
  `font:700 28px/1.2 ${FONT};letter-spacing:-.01em;color:${BRAND.ink};`;

/** The heading, with Fold at its right when the brand rules allow it for this email. */
function headingRow(o: EmailOptions): string {
  if (!o.mascot) {
    return `<tr><td style="padding:0 0 14px;${HEADING_STYLE}" class="h1 ink">${
      esc(o.heading)
    }</td></tr>`;
  }
  const m = o.mascot;
  return `<tr><td style="padding:0 0 14px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="${HEADING_STYLE}" class="h1 ink">${
    esc(o.heading)
  }</td><td width="${
    m.width + 14
  }" align="right" valign="middle" style="padding-left:14px;"><img src="${m.src}" width="${m.width}" height="${m.height}" alt="" style="display:block;border:0;"></td></tr></table></td></tr>`;
}

/** The whole email as one HTML document. */
export function renderEmail(o: EmailOptions): string {
  const logo = o.logoSrc ?? `${o.assetBase}${LOGO_PATH}`;
  const logoReverse = o.logoReverseSrc ?? `${o.assetBase}${LOGO_REVERSE_PATH}`;
  const home = o.homeUrl ?? o.assetBase;
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(o.heading)}</title>
<style>
  body{margin:0;padding:0;-webkit-text-size-adjust:100%}
  .logo-dark{display:none;max-height:0;overflow:hidden;mso-hide:all}
  @media (max-width:600px){.shell{padding:12px 8px!important}.inner{padding:26px 20px 22px!important}.h1{font-size:25px!important}.codeText{font-size:28px!important;letter-spacing:5px!important}}
  @media (prefers-color-scheme:dark){
    .page{background:#14170d!important}
    .card{background:#1d2213!important}
    .ink,.h1{color:#f1efe6!important}
    .muted{color:#a3a893!important}
    .olive{color:#bed742!important}
    .rule{border-bottom-color:#2f3622!important}
    .codebox,.notebox{background:#262d16!important}
    .warnbox{background:#2b1c0e!important;color:#f1efe6!important}
    .codeText{color:#bed742!important}
    .logo-light{display:none!important}
    .logo-dark{display:block!important;max-height:none!important;overflow:visible!important}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${BRAND.page};" class="page" bgcolor="${BRAND.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${
    esc(o.preheader)
  }${"&nbsp;&zwnj;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.page}" style="background:${BRAND.page};" class="page"><tr><td align="center" class="shell" style="padding:28px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td style="padding:0 6px 18px;" align="left">
      <a href="${
    esc(home)
  }" style="text-decoration:none;"><img src="${logo}" width="150" height="31" alt="OneLedger" class="logo-light" style="display:block;border:0;"><img src="${logoReverse}" width="150" height="31" alt="" class="logo-dark" style="display:none;border:0;"></a>
    </td></tr>
    <tr><td bgcolor="${BRAND.card}" class="card inner" style="background:${BRAND.card};border-radius:24px;padding:34px 34px 26px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        ${headingRow(o)}
    esc(o.heading)
  }</td></tr>
        ${o.blocks.map(renderBlock).join("\n        ")}
      </table>
    </td></tr>
    <tr><td style="padding:18px 10px 6px;font:400 12px/1.6 ${FONT};color:${BRAND.muted};" class="muted" align="center">
      ${o.reason}<br>
      <a href="${
    esc(home)
  }" style="color:${BRAND.olive};text-decoration:underline;" class="olive">OneLedger</a> &middot; Your money, in one clear ledger.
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
    h.replace(/<br\s*\/?>/gi, "\n").replace(
      /<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gi,
      "$2 ($1)",
    ).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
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
