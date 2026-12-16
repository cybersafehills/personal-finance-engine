import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * Resolves the local Supabase stack's API URL + service-role key.
 * Prefers explicit env vars (how CI wires this up, see
 * .github/workflows/ci.yml's e2e job) and falls back to `supabase status
 * --output json` for local developer ergonomics (`supabase start` then
 * `npx playwright test` with nothing else exported). Never reads
 * NEXT_PUBLIC_SUPABASE_URL/SUPABASE_URL from .env.local - those name the
 * linked production project (see web/.env.local), which this suite must
 * never touch.
 */
export function resolveLocalSupabaseCredentials(): { url: string; serviceRoleKey: string } {
  if (process.env.E2E_SUPABASE_URL && process.env.E2E_SUPABASE_SERVICE_ROLE_KEY) {
    return {
      url: process.env.E2E_SUPABASE_URL,
      serviceRoleKey: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY,
    };
  }

  // The Supabase CLI resolves its project by walking up from cwd looking
  // for supabase/config.toml, so this must run from the repo root
  // (one level above web/), not from web/ itself.
  const raw = execFileSync("supabase", ["status", "--output", "json"], {
    encoding: "utf8",
    cwd: path.resolve(__dirname, "..", ".."),
  });
  const status = JSON.parse(raw) as {
    API_URL?: string;
    SERVICE_ROLE_KEY?: string;
  };

  if (!status.API_URL || !status.SERVICE_ROLE_KEY) {
    throw new Error(
      "Could not resolve a local Supabase API URL/service-role key from " +
        "`supabase status`. Run `supabase start` first, or set " +
        "E2E_SUPABASE_URL/E2E_SUPABASE_SERVICE_ROLE_KEY explicitly.",
    );
  }

  return { url: status.API_URL, serviceRoleKey: status.SERVICE_ROLE_KEY };
}
