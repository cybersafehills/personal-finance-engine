import { ERROR_REPORT_OPTIONS, errorIntegrations } from "../../shared/error-report";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sdk: Promise<typeof import("@sentry/nextjs")> | undefined;

export function startClientErrors(): void {
  if (!dsn || sdk) return;
  // Loaded after the page, so it never delays it.
  sdk = import("@sentry/nextjs").then((sentry) => {
    sentry.init({
      dsn,
      ...ERROR_REPORT_OPTIONS,
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
      integrations: errorIntegrations,
    });
    return sentry;
  });
  sdk.catch(() => { /* blocked or offline: the page works without it */ });
}

/** For an error a page's own error screen caught. `where` is a fixed name, never data. */
export function reportClientError(error: unknown, where: string, digest?: string): void {
  sdk?.then((sentry) => {
    sentry.captureException(error, { tags: { where, ...(digest ? { digest } : {}) } });
  }).catch(() => {});
}
