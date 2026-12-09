# Notification content and communication guide

## Voice

| Style | Use for | Never for |
|---|---|---|
| Playful | Habit-building, product personality | Security, failed payments, billing problems, suspension, legal notices |
| Intelligent | Observations backed by data | Anything not derived from deterministic, tested calculations |
| Supportive | Progress and discipline | Guilt, comparison, "you should have" |
| Informative | Account and product facts | Urgency that is not real |
| Protective | Security and risk | Humour, Fold, emoji |

The database enforces two of these: `protective` copy cannot be Fold-voiced, and
`critical`/`high` priority cannot be `playful` or `supportive`.

## Fold

Fold may speak only for OneLedger's own friendly guidance: welcome, progress,
reminders, education. Fold must not appear in suspected fraud, account
compromise, failed financial transactions, serious security warnings, billing
disputes, suspension or legal notices. In code this is two layers: the fixed
allowlists in `web/lib/brand/fold.ts` (empty for ordinary events) and the
Fold-voiced flag on an *approved campaign template*. Use only the supplied
stills; do not redesign or animate Fold. Native lock screens cannot show
arbitrary mascot art; do not promise it.

Fold lines that assert a fact ("Your monthly report is ready", "Fold noticed a
change", "Fold approves: milestone reached") must come from the event that
proves it, never from a rotation. They are therefore not in the seeded library.

## Writing rules

1. One clear purpose per message; title <= 65 characters, body <= 178.
2. No amounts, balances, names or account details in authored copy (the
   validator rejects embedded amounts). Variables are a closed list:
   `first_name period category percent budget_name goal_name plan trial_end
   renewal_date currency`. Unknown variables and markup are rejected.
3. Do not claim to see activity outside OneLedger. **Life After *182#** is
   playful marketing: it never says or implies OneLedger knows whether someone
   dials `*182#`, and never asks for call, SMS or USSD access.
4. Do not promote something that does not work. A campaign that promotes a
   feature is bound to a `capability.*` switch that stays off until the feature
   is verified.
5. No guilt, shame, false urgency, or conclusions the data does not support.
   Inactivity is never read as financial distress.
6. Billing copy must match the authoritative plan, price, period, renewal date
   and auto-renewal status exactly, and must never say a user will be charged
   automatically unless that is true. Trial/billing messages are not seeded
   because billing is not connected.
7. Every actionable message has a destination key from the allowlist, or none.

## Localisation

English is the source. French and Kinyarwanda copy requires a human review
(`translation_reviewed`) before approval; the console will not approve it
otherwise. The two Kinyarwanda drafts in the library are unreviewed and are
**not** publishable until a fluent reviewer signs them off. Never auto-publish
financial, billing or security translations.

## Prohibited

Surveillance claims; manipulative urgency; repeated nagging after completion;
sending to people who opted out; putting sensitive details in a push body;
playful tone on serious events; promoting unbuilt or unverified features;
experimenting with whether security or required billing messages are delivered.


## Rules added in phase 3

- **No observation claims.** Never write copy that states or implies OneLedger can
  see what someone does outside it ("still dialing", "you keep using", "we noticed").
  Ask, invite or reminisce instead. The database rejects such copy
  (`implies_observation`).
- **Spending check-in** (`spending_changes`): sent only when this week's spending is
  at least 30% and RWF 10,000 above the average of the previous four weeks, with at
  least 10 transactions and 3 of 4 earlier weeks showing spending. Supportive,
  neutral, no figures in the copy, never Fold.
- **Trial and billing notices** are fixed in the database, plain and calm: no Fold,
  no playful tone, no urgency, no amounts. A trial notice always says data, exports
  and security settings are not affected.
