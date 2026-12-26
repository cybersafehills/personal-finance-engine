// Error reports from the browser. Off, and not downloaded, until NEXT_PUBLIC_SENTRY_DSN is
// set at build time. What a report may contain is decided in shared/error-report.ts.
import { startClientErrors } from "./lib/errors/client";

startClientErrors();
