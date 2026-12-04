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

Correction after user clarification: the Home balance-card privacy eye (eye / eye-off) uses the shared orange. The budget Plan control was restored to its original styling. The card dimensions and privacy toggle behavior are preserved. More shows descriptions only for Payment requests, Payment activity, Save On and USSD directory, plus the explicitly labelled partner previews/offers. Settings retains explanations for the Pay hold action, CSV import, Integrations, developer tools, account visibility, report delivery and sign-in/privacy distinctions. Familiar destinations lose redundant sentences. Appearance and App lock retain their actual current values. Existing black text and semibold labels remain.

Hidden More hints remain search metadata, so removing their visual copy does not reduce search coverage. Feature flags, routes and all existing draft/auth/onboarding/backend behavior remain untouched.


## Round two — after visual and layout feedback

The user rejected A/B/C because the appearance was too plain and the layouts did not suit them. `round-two.html` presents three new compositions; the native Send Money route remains unchanged.

| Concept | Different composition | Interaction and practical cost |
| --- | --- | --- |
| D — Amount canvas | Large green amount area; recipient and payer below; pinned amount summary and review | Amount is the visual starting point. Recipient is still required before review. More emphasis on amount means recipient information is lower down. Reuses the amount, receiver and account models with a native keyboard. |
| E — People first | Searchable recipient directory, then a bottom sheet containing amount and payer | Recipient selection scopes the next decision and keeps the directory clean. Adds a selection step; the sheet needs keyboard avoidance and scroll handling on small phones. New recipient and QR remain direct entry points. |
| F — Payment slip | Single paper-like surface connects From and To and contains the editable amount | Clear source/destination relationship with fewer separate cards. New recipients require a chooser, rather than an always-visible recipient input. Receipt styling must remain explicitly labelled as transfer details before submission, never as proof of payment. |

All three retain the same honest fee handling, editable draft, review and simulated provider action. Amount presets, recipient changes and account changes are interactive. E additionally supports live directory filtering and returning from its account chooser to the transfer sheet. These concepts do not add provider capabilities or new backend dependencies. The production work, after approval, must retain the conditional receiver/provider behavior described above.

Round two evidence: `round-two-comparison.png`, `design-d.png`, `design-e.png`, `design-e-transfer.png`, `design-f.png`, and `round-two-verification.json`. They are browser prototypes with fictional data. Checks cover all three at 375/390/430 px, no horizontal overflow, review/demo handoff, and E search, amount presets and account selection. Reproduce with `NODE_PATH=/absolute/path/to/web/node_modules node verify-round-two.cjs`.

The updated app's Home tests (30), lint and typecheck pass. Wallet fixtures with the original and current cards both measure 189 px with the same Plan control at 375/390/430 px in both themes. The screenshot in `../menu-refinements/wallet-light.png` shows the orange privacy eye and restored white budget icon.

## Keypad retained — upper-section concepts G/H/I

The user clarified that the existing lower keypad view should stay, and only the upper section needs redesigning. `keypad-upper.html` supersedes the previous rounds as the current design discussion. It keeps a shared lower panel across all three samples: amount, delete, phone-layout keypad, Send and QR shortcut. No new review step or native app change is introduced by this round.

- G: recent avatars, compact outlined receiver field, paying account as a simple line. Closest to the current screen and easiest to adopt.
- H: green receiver panel, smaller recent-recipient chips, separate paying-account row. Gives the destination stronger visual emphasis.
- I: recent-recipient chips above a grouped receiver/account panel. Keeps transfer details together while leaving the keypad prominent.

All have Contacts, New recipient, alphabetic input and a header menu for existing additional payment options. The keypad edits the selected receiver or amount, with an explicit active-entry caption. No replacement contacts API, account API or payment behavior is proposed. Production implementation must preserve all draft, parser, provider, fee, scanner and eligibility behavior described earlier. The prototype uses masked sample numbers and performs no network calls or financial actions.

Browser captures: `keypad-upper-comparison.png`, `design-g.png`, `design-h.png`, `design-i.png`. `keypad-upper-verification.json` records nine runs at 375×667, 390×844 and 430×932, verifying that the lower panel markup and position are identical across concepts for each viewport. Additional checks exercise receiver/amount keypad entry, contact selection, account selection and a demo-only Send action. Upper content scrolls on short screens while the keypad stays pinned. These are browser design samples, not native screenshots.

Reproduce: `NODE_PATH=/absolute/path/to/web/node_modules node verify-keypad-upper.cjs`.

## Save On visible in G/H/I

`keypad-saveon.html` adds an illustrative eligible offer directly above Enter amount, inside the pinned lower panel. It retains the amount display, keypad, Send and QR controls. Upper layouts are tightened to fit the extra banner; on short screens the upper content can scroll.

The demonstration uses the existing app's educational example: RWF 180,000 as 150,000 + 30,000, illustrating fees of 1,500 versus 500 and savings of 1,000. These are explicitly example figures, not a live tariff lookup or provider offer. Production would show only the server-calculated eligible offer and preserve the existing SaveOnBanner/SaveOnSheet logic.

Tap the banner for a bottom sheet showing the example comparison, parts, separate-approval explanation and demo-only split/single actions. Back to amount closes the sheet without changing the draft. Editing the amount hides the fixed example offer. No plan, dialer or payment is created. Native app files remain unchanged.

Evidence: `saveon-comparison.png`, `saveon-g.png`, `saveon-h.png`, `saveon-i.png`, `saveon-details.png` and `saveon-verification.json`. Nine browser runs at 375×667, 390×844 and 430×932 verified placement above the amount, sheet opening, draft preservation on dismissal, demo-only actions, stale sample-offer removal after amount edits and no horizontal overflow. Reproduce using `NODE_PATH=/absolute/path/to/web/node_modules node verify-saveon.cjs`.
