// Renders the OneLedger Auth email templates from web/lib/email, and keeps a copy of the
// layout where the Supabase Edge Functions can import it (they can't reach into web/).
//
//   deno run -A scripts/build-email-templates.ts           # write the files
//   deno run -A scripts/build-email-templates.ts --check   # fail if they are out of date
import { ASSET_BASE, AUTH_TEMPLATES, bilingualSubject, IS_FRENCH } from "../web/lib/email/auth-templates.ts";
import { renderEmail } from "../web/lib/email/layout.ts";

const root = new URL("../", import.meta.url);
const check = Deno.args.includes("--check");

const outputs = new Map<string, string>();
for (const t of AUTH_TEMPLATES) {
  outputs.set(
    `supabase/templates/${t.file}`,
    `{{ if ${IS_FRENCH} }}${renderEmail(t.buildFr(ASSET_BASE))}{{ else }}${renderEmail(t.build(ASSET_BASE))}{{ end }}\n`,
  );
}

// The subjects live in config.toml, which is written by hand: check they match.
const toml = await Deno.readTextFile(new URL("supabase/config.toml", root));
let wrongSubjects = 0;
for (const t of AUTH_TEMPLATES) {
  const line = `[auth.email.template.${t.key}]\nsubject = ${JSON.stringify(bilingualSubject(t))}\n`;
  if (!toml.includes(line)) {
    console.error(`supabase/config.toml: expected\n${line}`);
    wrongSubjects++;
  }
}
const layout = await Deno.readTextFile(
  new URL("web/lib/email/layout.ts", root),
);
outputs.set(
  "supabase/functions/_shared/email-layout.ts",
  "// GENERATED from web/lib/email/layout.ts by scripts/build-email-templates.ts. Do not edit.\n" +
    layout,
);

let stale = 0;
for (const [path, text] of outputs) {
  const url = new URL(path, root);
  const current = await Deno.readTextFile(url).catch(() => null);
  if (current === text) continue;
  if (check) {
    console.error(`out of date: ${path}`);
    stale++;
  } else {
    await Deno.writeTextFile(url, text);
    console.log(`wrote ${path}`);
  }
}
if (stale || wrongSubjects) Deno.exit(1);
