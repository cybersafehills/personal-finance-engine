// What an error report may contain, for the website and the phone apps. Error messages
// here can hold names, amounts or message text, and some page addresses carry a secret
// (/r/:token, /join/:code, /advertiser/:token, /verify/:token). So a report is rebuilt
// from an allowed list instead of having bad parts removed: the kind of error, where in
// our code it happened, and the version, browser and phone type. Never its message, the
// page address, headers, cookies, what the person did before, or who they are.
//
// supabase/functions/_shared/error-report.ts sends the same shape from the server functions.
// The privacy policy ("Error reports") describes exactly this: change both together.

type Bag = Record<string, unknown>;

const TAGS = ["where", "route", "route_type", "digest"];
const CONTEXTS: Record<string, readonly string[]> = {
  os: ["name", "version"],
  browser: ["name", "version"],
  runtime: ["name", "version"],
  device: ["family", "model", "model_id"],
  app: ["app_version", "app_build"],
};
const FRAME = ["function", "module", "lineno", "colno", "in_app", "platform", "instruction_addr", "addr_mode"];
const NAME = /^[A-Za-z_$][\w$.]{0,79}$/;

const bag = (v: unknown): Bag => (v && typeof v === "object" && !Array.isArray(v) ? v as Bag : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function pick(from: unknown, keys: readonly string[]): Bag {
  const source = bag(from);
  const out: Bag = {};
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string") out[key] = value.slice(0, 200);
    else if (typeof value === "number" || typeof value === "boolean") out[key] = value;
  }
  return out;
}

/** A script's address, or null when it is a page's own: that one can hold a secret. */
export function codeLocation(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const path = value.split(/[?#]/)[0].slice(0, 300);
  return /\.(m?[jt]sx?|c[jt]s|bundle|jsbundle|hbc)$/.test(path) || /^(node:|\[native code\]|<anonymous>|native$)/.test(path)
    ? path
    : undefined;
}

function frame(value: unknown): Bag {
  const f = bag(value);
  const filename = codeLocation(f.filename);
  const absPath = codeLocation(f.abs_path);
  return {
    ...pick(f, FRAME),
    ...(filename ? { filename } : { filename: "[page]" }),
    ...(absPath ? { abs_path: absPath } : {}),
  };
}

function exception(value: unknown): Bag {
  const e = bag(value);
  const stack = bag(e.stacktrace);
  return {
    type: typeof e.type === "string" && NAME.test(e.type) ? e.type : "Error",
    value: "[message removed]",
    ...(e.mechanism ? { mechanism: pick(e.mechanism, ["type", "handled", "synthetic", "exception_id", "parent_id"]) } : {}),
    ...(Array.isArray(stack.frames) ? { stacktrace: { frames: stack.frames.map(frame) } } : {}),
  };
}

/** The report to send, or null when it is not an error. Used as Sentry's beforeSend. */
export function scrubErrorEvent<T extends object>(event: T): T | null {
  const e = bag(event);
  const values = list(bag(e.exception).values);
  if (values.length === 0) return null;
  const contexts: Bag = {};
  for (const [name, keys] of Object.entries(CONTEXTS)) {
    const kept = pick(bag(e.contexts)[name], keys);
    if (Object.keys(kept).length > 0) contexts[name] = kept;
  }
  const sdk = bag(e.sdk);
  const images = list(bag(e.debug_meta).images)
    .map((image) => ({ ...pick(image, ["type", "debug_id"]), code_file: codeLocation(bag(image).code_file) }))
    .filter((image) => image.code_file);
  return {
    ...pick(e, ["event_id", "timestamp", "platform", "level", "release", "dist", "environment"]),
    exception: { values: values.map(exception) },
    tags: pick(e.tags, TAGS),
    contexts,
    ...(images.length > 0 ? { debug_meta: { images } } : {}),
    // Tells the service not to work out an address from the connection.
    sdk: { ...pick(sdk, ["name", "version"]), settings: { infer_ip: "never" } },
  } as unknown as T;
}

/** Settings shared by every place that starts the SDK: errors only. */
export const ERROR_REPORT_OPTIONS = {
  sendClientReports: false,
  maxBreadcrumbs: 0,
  sampleRate: 1,
  beforeSend: <T extends object>(event: T) => scrubErrorEvent(event),
};

/** Only what finds and groups errors: no sessions, breadcrumbs, request data, tracing or replay. */
const INTEGRATIONS = new Set([
  "GlobalHandlers", "BrowserApiErrors", "OnUncaughtException", "OnUnhandledRejection", "ReactNativeErrorHandlers",
  "Dedupe", "FunctionToString", "InboundFilters", "EventFilters",
  "NextjsClientStackFrameNormalization", "DistDirRewriteFrames", "RewriteFrames", "DebugMeta",
]);
export const errorIntegrations = <T extends { name: string }>(defaults: T[]): T[] =>
  defaults.filter((integration) => INTEGRATIONS.has(integration.name));
