# Orange primary actions, receiver cursor and concise payment screens

Primary action buttons now use the shared brand orange. Mobile Button's primary/accent/positive/urgent variants use brandAmber, brandAmberPressed and onAmber. The custom Pay launcher primary action follows the same roles. Loading, disabled behavior and action hierarchy are preserved; financial status colours and destructive controls retain their meaning.

The same source (`design-system/oneledger-brand-accent.json`) generates primary action CSS for web, platform console and marketing. Each app imports a local generated file so builds do not depend on access outside their application root. Existing filled action roles and marketing's btn-primary use those values, including hover and readable foregrounds. Financial data chips/amounts are not selected by the action rules. `scripts/generate-brand-accent.py --check` validates native and browser outputs together.

The active ReceiverField explicitly focuses its TextInput with the phone keyboard suppressed. Its native caret is visible and uses a contrasting colour on the green panel. Programmatic keypad updates keep selection at the end, matching the existing append/delete keypad behavior; moving to amount or disabling the field blurs it. This is the platform caret, not a decorative animation.

## Copy cleanup requested from the device screenshot

Removed the duplicate PaymentCheck block from Send money / Pay merchant and deleted the now-unused component. Receiver, payer and amount already appear in their editable controls. Existing validation, receiver-type correction, provider preparation, request/scan review routing, Save On calculations, idempotency and draft behavior remain unchanged.

Additional cleanup:

- Removed repeated PIN/dialer paragraphs from the Pay launcher, eKash and USSD pages, the arbitrary-code privacy paragraph, and the prefilling explanation under Send.
- Removed repeated create-request disclaimers and the post-create paragraph; request details and actual paid/verified status remain.
- Removed self-repeating subtitles from Payment templates, Payment activity, Payment requests and Pay a request.
- Save On educational sections remain available but are collapsed by default, including for new users. The actual offer retains fee comparison, savings, parts, separate-approval effort, limits and source; a repeated general explanation was removed.
- Integrations drops its generic introduction, redundant tracking explanation, repeated Reports/Statements/account row descriptions and the unavailable-connectors roadmap note. CSV format, actual account/provider/currency data, connection states and export scope/confirmation remain.

Errors, missing permissions, consent context, eligibility/limit messages, irreversible-action confirmations and concrete payment details remain when they help a user choose or complete an action. This is a targeted content audit of the payment flow, its shared components and Integrations; help/legal content is still accessible separately.

## Verification

The initial orange/cursor full mobile run passed 213 suites / 1,967 tests. Browser checks against actual native components and compiled web/console/marketing CSS covered light/dark primary fills, hover fills, preserved financial status colours, receiver focus after keypad input, caret position and leaving focus for amount entry. Captures are fictional-data component fixtures, not native device screenshots.

The actual web, console and marketing global CSS compiled with Tailwind/PostCSS. The marketing Astro production build passed. Native typecheck/lint and iOS/Android/web JavaScript exports passed. No remote web/console/marketing deployment, native release or real payment was performed. Final cleanup regression results are recorded below.

Final cleanup validation: **213 mobile suites / 1,967 tests passed**, plus **7 targeted Integrations tests**. Typecheck, lint and iOS/Android/web JavaScript exports passed after the cleanup. Link/scan payment review guards remain tested even though their static explanatory prose is absent. Generated colour outputs passed the consistency check.
