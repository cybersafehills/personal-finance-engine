# Error reports (Sentry)

Built, and **off** until the settings below exist. Without them nothing is downloaded or sent.

## What a report contains

The type of error, where in our code it happened, a fixed name for the job or route, and the
app, browser and phone type. Never the error's message, the page address, request headers,
who the person is, or what they did before. No tracing, sessions, replay or logs.

`web/shared/error-report.ts` decides this for the website and apps, and
`supabase/functions/_shared/error-report.ts` for the server functions. Reports are rebuilt from
an allowed list, so a new SDK field is dropped by default. Change the privacy policy
("Error reports") together with either file.

The phone apps report JavaScript errors only. Native crashes stay with Apple and Google.
The staff console (`platform/`) and the marketing site do not report.

## Switching it on

1. Create a Sentry organisation in the EU region, with three projects: web, mobile, functions.
   In each, open Security & Privacy and turn on **Prevent Storing of IP Addresses**. Do this
   before step 2: the privacy policy says we ask for it.
2. Set these. The address (DSN) is public by design; the auth token is a secret.

| Where | Name | Value |
|---|---|---|
| Vercel `web`, Production | `NEXT_PUBLIC_SENTRY_DSN` | web DSN |
| Vercel `web`, Production | `SENTRY_ORG`, `SENTRY_PROJECT_WEB`, `SENTRY_AUTH_TOKEN` | for readable reports |
| Supabase function secrets | `SENTRY_DSN` | functions DSN |
| EAS, production | `EXPO_PUBLIC_SENTRY_DSN` | mobile DSN |
| EAS, production | `SENTRY_ORG`, `SENTRY_PROJECT_MOBILE`, `SENTRY_AUTH_TOKEN` | for readable reports |

3. Publish the privacy policy first (it is part of the web deploy). Then redeploy web, and
   make a new phone build: a build already in TestFlight cannot start reporting.
4. Before submitting that build, add **Crash Data** in App Store Connect (App Functionality,
   not linked, no tracking) and Crash logs in Play Console.
5. Add an alert rule in Sentry that emails you on a new error, then cause one and check it
   arrives without personal details.
