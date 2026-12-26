import { ERROR_REPORT_OPTIONS, errorIntegrations } from "../../shared/error-report";

// Error reports from the Next server. Off until NEXT_PUBLIC_SENTRY_DSN is set.
const enabled = () => Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN);

export async function startServerErrors(): Promise<void> {
  if (!enabled()) return;
  const sentry = await import("@sentry/nextjs");
  sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    ...ERROR_REPORT_OPTIONS,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    integrations: errorIntegrations,
  });
}

/** `where` and `route` are fixed names from our code, never data. Never throws. */
export async function reportServerError(
  error: unknown,
  tags: { where: string; route?: string; route_type?: string },
): Promise<void> {
  if (!enabled()) return;
  try {
    const sentry = await import("@sentry/nextjs");
    sentry.captureException(error instanceof Error ? error : new Error("Not an Error"), { tags });
    // A serverless function can stop as soon as it answers.
    await sentry.flush(2000);
  } catch { /* reporting must never change the answer */ }
}
