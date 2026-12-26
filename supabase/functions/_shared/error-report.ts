// Error reports from the Edge Functions, sent to the same Sentry account as the website and
// apps. Off until the SENTRY_DSN secret is set. Same rule as web/shared/error-report.ts: the
// kind of error and where in our code it happened, never its message (which can hold a name,
// an amount or a money message), the request, or whose it was.
//
// A plain HTTPS request instead of the SDK: these functions need one call, not a runtime hook.

export type ErrorReport = Record<string, unknown>;

/** Where to send, from "https://<key>@<host>/<project>". Null when it isn't one. */
export function parseDsn(
  dsn: string | undefined,
): { url: string; key: string } | null {
  try {
    const u = new URL(dsn ?? "");
    const project = u.pathname.replace(/^\/+/, "");
    if (u.protocol !== "https:" || !u.username || !/^\d+$/.test(project)) {
      return null;
    }
    return {
      url: `https://${u.host}/api/${project}/envelope/`,
      key: u.username,
    };
  } catch {
    return null;
  }
}

/** V8 stack lines, oldest call first. The first line, with the message, is never read. */
export function stackFrames(stack: string | undefined): ErrorReport[] {
  const frames: ErrorReport[] = [];
  for (const line of (stack ?? "").split("\n")) {
    const m =
      /^\s+at (?:(?:async )?([\w$.<>\[\] ]{1,120}) \()?((?:file|https?|node|ext):[^\s()]+):(\d+):(\d+)\)?$/
        .exec(line);
    if (!m) continue;
    const filename = m[2].split(/[?#]/)[0].slice(0, 300);
    frames.push({
      ...(m[1] ? { function: m[1] } : {}),
      filename,
      lineno: Number(m[3]),
      colno: Number(m[4]),
      in_app: filename.includes("/functions/"),
    });
  }
  return frames.slice(0, 50).reverse();
}

export function buildErrorReport(
  error: unknown,
  name: string,
  now = new Date(),
): ErrorReport {
  const type =
    error instanceof Error && /^[A-Za-z_$][\w$.]{0,79}$/.test(error.name)
      ? error.name
      : "Error";
  const frames = error instanceof Error ? stackFrames(error.stack) : [];
  return {
    event_id: crypto.randomUUID().replaceAll("-", ""),
    timestamp: now.getTime() / 1000,
    platform: "javascript",
    level: "error",
    environment: "production",
    tags: { where: `function:${name}` },
    exception: {
      values: [{
        type,
        value: "[message removed]",
        ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
      }],
    },
    sdk: {
      name: "oneledger.edge",
      version: "1",
      settings: { infer_ip: "never" },
    },
  };
}

/** Never throws, and gives up after two seconds. */
export async function reportFunctionError(
  error: unknown,
  name: string,
  dsn: string | undefined = Deno.env.get("SENTRY_DSN"),
  send: typeof fetch = fetch,
): Promise<void> {
  const target = parseDsn(dsn);
  if (!target) return;
  try {
    const report = buildErrorReport(error, name);
    const body = [{ event_id: report.event_id }, { type: "event" }, report]
      .map((part) => JSON.stringify(part)).join("\n");
    const response = await send(target.url, {
      method: "POST",
      headers: {
        "content-type": "application/x-sentry-envelope",
        "x-sentry-auth":
          `Sentry sentry_version=7, sentry_key=${target.key}, sentry_client=oneledger.edge/1`,
      },
      body,
      signal: AbortSignal.timeout(2000),
    });
    await response.body?.cancel();
  } catch { /* reporting must never change the answer */ }
}

/** A handled failure is answered with a 5xx: there is no error object left to describe. */
class ServerErrorAnswer extends Error {
  override name = "ServerErrorAnswer";
}

type Handler = (req: Request) => Response | Promise<Response>;

/** Wraps a function's handler: reports what it throws and any 5xx it answers, and changes neither. */
export function withErrorReports(
  name: string,
  handler: Handler,
  report: (error: unknown, name: string) => Promise<void> = reportFunctionError,
): (req: Request) => Promise<Response> {
  return async (req) => {
    let response: Response;
    try {
      response = await handler(req);
    } catch (error) {
      await report(error, name);
      throw error;
    }
    if (response.status >= 500) {
      await report(new ServerErrorAnswer(), `${name}:${response.status}`);
    }
    return response;
  };
}
