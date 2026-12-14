// A stand-in for the Supabase gateway in front of the throwaway PostgREST:
// /rest/v1 is forwarded unchanged, /auth/v1/user echoes the signed token.
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";

const api = `http://127.0.0.1:${process.env.ROWCAP_APIPORT ?? 56998}`;
const secret = "row-cap-local-only-secret-not-a-real-key-000000";
const psqlBin = `${process.env.PG_BIN_DIR ?? "/opt/homebrew/opt/postgresql@17/bin"}/psql`;

export function sql(text) {
  return execFileSync(psqlBin, ["-h", "localhost", "-p", process.env.ROWCAP_PGPORT ?? "56999",
    "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], { input: text, encoding: "utf8" }).trim();
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
export function token(claims) {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

export async function startGateway() {
  const hooks = [];
  const server = createServer(async (req, res) => {
    if (req.url.startsWith("/auth/v1/user")) {
      const claims = JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url"));
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id: claims.sub, email: "user@row-cap.test", created_at: "2026-01-01T00:00:00Z", factors: [] }));
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const headers = { ...req.headers };
    delete headers.host; delete headers.connection; delete headers["content-length"];
    const reply = await fetch(api + req.url.replace(/^\/rest\/v1/, ""), {
      method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const out = Buffer.from(await reply.arrayBuffer());
    const passed = Object.fromEntries([...reply.headers].filter(([k]) => ["content-type", "content-range"].includes(k)));
    // A write that lands between one page and the next: it runs before the
    // caller has the page, so the next request already sees it.
    const at = hooks.findIndex((hook) => hook.match(decodeURIComponent(req.url)));
    if (at >= 0) {
      try { hooks.splice(at, 1)[0].run(); } catch (error) { console.error("hook failed:", error.message.slice(0, 600)); }
    }
    res.writeHead(reply.status, passed);
    res.end(out);
  });
  // The hosted gateway also has a header limit; 16 kB keeps an unchunked
  // `in.(...)` list of a thousand ids visibly broken here too.
  server.maxHeaderSize = 16 * 1024;
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${server.address().port}`;
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = token({ role: "anon" });
  process.env.SUPABASE_URL = url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = token({ role: "service_role" });
  return {
    url,
    close: () => server.close(),
    afterResponse: (match, run) => hooks.push({ match, run }),
    pendingHooks: () => hooks.length,
  };
}
