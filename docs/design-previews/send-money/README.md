# Send Money design review

Status: three interactive concepts for user approval. The native Send Money screen (`pay-new.tsx`) has not been changed.

Open `index.html` in a browser. Use `?design=a`, `?design=b`, or `?design=c` for a single phone layout. A local static server can also serve this directory. No dependencies, API requests, analytics, camera access, dialer links or financial writes are used. All identities, masked numbers and account choices are fictional. The populated starting state illustrates a restored draft, not automatic selection of a recent recipient in a future implementation.

## Why these three

| Concept | Structure | Best use | Trade-off |
| --- | --- | --- | --- |
| A — Clear transfer form | Recipient, amount and paying account on one page; explicit review next | Recommended default for mixed new and repeat recipients | Phone keyboard takes space while editing; form must scroll above a pinned action |
| B — Guided transfer | Recipient → amount/account → review; back retains entries | First-time users and unfamiliar receivers | Adds a step for repeat transfers |
| C — Quick repeat | Recent recipients, selected receiver card, amount-only keypad, account selector | Frequent transfers to familiar recipients | New receiver is less prominent; unsuitable as the only entry point for merchant codes/USSD |

These are information architecture alternatives rather than three decorative variations. Cream canvas, green account context, orange primary actions, black text, rounded surfaces and Geist match the app. All concepts use a separate review step so entering details cannot immediately open the provider. Review distinguishes the supplied contact name from a verified beneficiary and leaves unverified fees with the provider.

## Feasibility and scope after approval

Reuse `usePaymentDraft` and its user/Space isolation, current receiver parsing and manual bank/merchant correction, account eligibility, trusted recipients, existing scanner feature flag, pay-config checks, Save On tariff/ceiling distinctions and existing provider preparation/handoff. The previews simplify these conditional branches to make layout comparisons clear; they do not replace them or demonstrate every provider.

- A: existing fields can be composed into normal labelled sections. Use the phone keyboard only for the active field. Keep native keyboard avoidance, scrolling and a pinned review action.
- B: put a small step state above the same draft model. Validate the current step and preserve all fields when going back; show inline errors and account availability before review.
- C: reuse QuickRow and the keypad, constrain the keypad to amounts, keep the selected recipient and paying account visible, and separate ordinary transfers from general USSD commands. Add a direct new-recipient path rather than using a number pad for two fields at once.
- All: revalidate receiver/account/amount and fee availability at review and provider handoff. Preserve loading/error/retry, duplicate-submission guards, accessibility, large text, draft restoration, provider menu fallbacks and feature gates. Show published fees only when available; never fabricate fees, verified names, balances or payment success.

The prototypes' masked fictional receiver strings are for presentation; production review must show the actual complete receiver unless privacy mode is explicitly enabled. The prototype account chooser illustrates a selection interaction, not a claim that every account supports every route.

## Verification

`verification.json` records nine browser runs: each design at 375, 390 and 430 px widths. Checks cover no horizontal overflow, navigation to review, demo-only provider action, account change and the C keypad. All ran without browser errors. `comparison.png`, `design-a.png`, `design-b.png`, `design-b-amount.png` and `design-c.png` are browser prototype captures, not native app screenshots.

To reproduce with Playwright installed: `NODE_PATH=/absolute/path/to/web/node_modules node verify.cjs`.

## App changes delivered alongside this review

The Home balance-card Plan control now has the same shared orange fill as Pay, with a contrasting target/percentage; its dimensions, budget status arc and Plan route are preserved. More shows descriptions only for Payment requests, Payment activity, Save On and USSD directory, plus the explicitly labelled partner previews/offers. Settings retains explanations for the Pay hold action, CSV import, Integrations, developer tools, account visibility, report delivery and sign-in/privacy distinctions. Familiar destinations lose redundant sentences. Appearance and App lock retain their actual current values. Existing black text and semibold labels remain.

Hidden More hints remain search metadata, so removing their visual copy does not reduce search coverage. Feature flags, routes and all existing draft/auth/onboarding/backend behavior remain untouched.
