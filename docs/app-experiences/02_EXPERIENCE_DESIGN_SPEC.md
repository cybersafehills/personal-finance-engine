# App Experience — design specification

## Information architecture

```
Settings
└── Appearance
    ├── App Experience  ── "Where OneLedger opens": Classic | Express   (only when the flag is on and Pay is available)
    ├── Theme           ── Automatic | Light | Dark                     (unchanged, independent)
    └── Motion and feedback
```

Mobile: Appearance shows one row "Where OneLedger opens · Classic/Express"
that opens the dedicated App Experience screen (`app/(app)/app-experience.tsx`).
The Settings list shows the current value next to Appearance
("Automatic · Express").

Web: the App Experience section sits at the top of /settings/appearance
(`#app-experience` anchor, used by the discovery cards).

## Selection screen

- Two options as an accessible radio group, each with name, one-line
  description, "Opens on Home/Pay", and a selected state that is announced
  and shown by text ("Selected"), not colour alone.
- A schematic preview of each start screen drawn from design tokens
  (decorative; `aria-hidden` on web, one accessible label on mobile). The
  full, live preview is the real screen itself: after saving, "Open Pay now"
  / "Open Home now" navigates there. Opening a screen never saves anything.
- "This phone" / "Only this browser" scope control.
- After a change: a polite live-region confirmation, "Open … now", and Undo.
- Footer copy: changing this never changes records, plan or features.
- If Express is selected but cannot apply (flag off / Pay unavailable), an
  honest line explains that OneLedger opens on Home.

## Express landing (Pay home)

Order (mobile `features/app-experience/ExpressHome.tsx`, web `app/pay/page.tsx`):

1. Title "Pay" + "Prepare a payment or find a USSD code."
2. Favourites (mobile): up to four pinned services; "Add"/"Edit".
3. The existing Pay launcher content, embedded: Scan to pay, Request payment,
   My Banks, the six service tiles (with "Coming later" where unavailable),
   "Open USSD directory". Web: the six actions + directory link + "More ways
   to pay" (opens the existing launcher for Scan/requests).
4. People you pay (existing quick contacts; tap → payment form prefilled with
   the person; amount and confirmation still required).
5. Recent payments (5) with the existing honest status labels; "All activity".
6. The hand-off explanation (OneLedger prepares, your provider completes).
7. "Go to your dashboard".

The dock / bottom bar is unchanged; Home is one tap away. Visiting Home or
Pay never changes the saved experience.

## States

| State | Behaviour |
|---|---|
| Loading config | "Loading…" (mobile); web renders server-side |
| Pay unavailable | Mobile: empty state with "Go to Home"; web `/pay` redirects to Home |
| No favourites | Hint "Pin up to four services…" + "Add" |
| No people | "New" tile only (mobile); section hidden (web) |
| No payments | "No payments yet" |
| Activity failed | "Couldn't load recent payments" (tap to retry) — the rest of Pay still works |
| Amounts hidden | Recent amounts render `••••••` with "Amount hidden" accessible name |

## Discovery

- Announcement (Home): "Your OneLedger, your way." / "Explore app
  experiences" / "Maybe later" / ✕ Dismiss.
- Settings card: "Make it yours" / "Show me how" / ✕.
- Inline cards, never modal; never shown over first-run onboarding cards on web.

## Accessibility

Native radio inputs on web; `role="radio"` rows with selected state on mobile;
44px minimum targets; reorder favourites with Move up / Move down (no drag);
live-region confirmations; reduced motion untouched (no new animation);
hidden amounts never reach the accessibility tree.

## Native considerations

Express lands on the `pay` tab route (`/pay`), which is a tab path, so the dock
stays visible and the Pay button keeps its normal behaviour.
