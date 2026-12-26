# Privacy updates for usage sharing

**Wording approved by the owner and applied to `release/ios-1.0-rc`, 16 December 2026. Nothing here is
live, and App Store Connect has not been changed.** It is not legal advice.

**Update, 26 December 2026 (not live):** if the person agrees, our database also records that they added
their first transaction, and that a trial or subscription started and its plan. No amount, name or
transaction id. The policy text was changed to say so.

#451 turns the new onboarding on in App Store builds. It includes a tick box, off by default: "Help
improve onboarding by sharing product usage".

## What the app really does

| Data | When | Where it goes |
|---|---|---|
| Setup answers: reason, challenges, goals, habits, kinds of account, preferred plan; a link's campaign | Always, if the person answers | `onboarding_personalization`, linked to the account |
| Usage events: app opened; account created and confirmed; setup and plan screens seen, finished, skipped or closed; plan options chosen; which screen version was shown | Only if the box is ticked | `growth_events`, linked to the account |

- Nothing is sent before an account exists. Until then, events wait on the phone.
- Events go to our own database, not to an analytics company. The staff console shows totals.
- They hold no transactions, balances, messages or contacts.
- Turning it off in Settings, Goals & preferences, then Save, deletes the events.
- Account erasure deletes both tables' rows. There is no other time limit.

## 1. Privacy policy

The live policy says: "If you agree during setup, we also record which setup and plan screens you view." That
leaves out app opens, choices and account steps, the purpose, and how long it is kept. It does not name
the setup answers.

**Information we collect**, replacing that sentence:

> **Setup answers:** what you choose when you set up the app, such as what you want to use OneLedger for,
> your goals, how you keep track of money now, the kinds of account you use and the plan you prefer. If
> you came from one of our links, we may record which one.
>
> **Usage sharing (optional):** if you agree during setup or in Settings, we record when you open the app,
> when you create and confirm your account, which setup and plan screens you see, finish, skip or close,
> which version of a screen you were shown, and which plan options you choose. This is linked to your
> account. It does not include your transactions, balances, messages or contacts.

**Why we use it**, added:

> To suggest where to start and which plan may suit you, from your setup answers.
>
> If you agree to usage sharing, to learn how people use setup and come back to the app, and to improve it.

**How long we keep it**, added:

> Usage sharing records are kept until you turn usage sharing off or your account is erased; turning it
> off deletes them.

"We do not use advertising cookies or third-party analytics" stays: it is still true.

## 2. Privacy choices page

> Usage sharing: in the app, open Settings, then Goals & preferences. Turn it off and save. This also
> deletes what was recorded.

## 3. App Privacy in App Store Connect

One answer changes. The list stays at 13 types.

| Type | Purpose now | Purpose proposed | Linked | Tracking |
|---|---|---|---|---|
| Product Interaction | App Functionality | App Functionality, **Analytics** | Yes | No |

Setup answers need no new answer if they count as Other Financial Info, which already lists App
Functionality and Product Personalization. Confirm that reading.

## 4. The app

- Privacy manifest: the same Analytics purpose for Product Interaction.
- In-app copies of both pages, generated from the website.

## 5. Google Play, when its form is filed

App interactions: add the **Analytics** purpose. Collected, optional, not shared.

## Order

1. Done: wording approved and applied to the branch.
2. Put the web pages live, with the date on both set to that day (they say 16 December). Then rerun
   `node scripts/legal-content.js` in `oneledger-mobile`.
3. Change the App Privacy answer and publish it.
4. Build the app.

If 1.0 ships without usage sharing, only the setup answers wording is still needed.

## For the owner to decide

- **Time limit.** The database sets none. A limit, such as 12 months, would need a small clean-up job.
- **Legal review** of the new wording, with `legal-review-brief.md`.
