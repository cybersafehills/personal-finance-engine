# Notification & engagement ecosystem — status and acceptance matrix

> Deployment correction, 11 December 2026: the hosted schema and engagement/trial cron
> jobs were inspected during the Growth V2 audit and are already installed. Engagement,
> engagement push, subscription billing capability and subscription-notification controls
> remain disabled. The implementation/checkpoint matrix below predates that inspection;
> “not applied” describes its original checkpoint, not current hosted installation state.
> No controls or hosted jobs were changed by the Growth V2 continuation.

## Go-live (migration 20270330000000)

Owner decision, 2026-12-20: notifications run live, with no second-person step.

- Approval needs an Owner signed in through MFA. The author-vs-approver rule
  (20270216000000) is removed; the submitter may approve, and every decision is audited.
- Live on apply: master `engagement` on; the six series (money_moments, fold_says,
  first_steps, we_miss_you, spending_changes, life_after_182) active with their English
  templates that pass the content rules.
- Held: all Kinyarwanda (`rw`) drafts, until a native speaker reviews them. Users fall
  back to English.
- Off: `engagement_push` (no FCM/APNs credentials, no real-device test),
  `subscription_notifications` and `capability.*` (pricing hold; no billing provider).
- Sends are in-app only and start at the next 30-minute cron tick after merge.

Historical checkpoint below (before go-live). Everything here shipped **dark**. Nothing is deployed, no migration is applied to
production, and no campaign is active. "Verified" means exercised by the
migration harness (`supabase/migrations/tests/notification_engagement.sh`),
typecheck, lint or unit tests in this worktree. Nothing was tested on a real
device or against a real push/email provider.

| Area | State | Evidence / gap |
| --- | --- | --- |
| Central engine on existing spine (`notifications`, `enqueue_notification`) | Built | Harness: dedupe, gate, idempotent runs |
| Policy gate (opt-in, quiet hours in user TZ, window, weekly cap, capability, pause) | Built | Harness incl. DST case |
| Settings + privacy modes + quiet hours (web) | Built | Typecheck/lint; not browser-tested |
| Settings on mobile | Built (tips, push tips, Fold, quiet hours and their times in 1-hour steps, lock-screen detail) | tsc/eslint/jest; **not run on a device** |
| Push privacy (private default, dispatch-time revalidation) | Built | Harness; **no real-device push test** (no FCM/APNs credentials) |
| Templates: validation, approval, four-eyes, frozen once approved | Built | Harness |
| Campaigns: draft→approved→active, kill switch, scheduler tick | Built | Harness; cron SQL written, **not applied** |
| Experiments: deterministic assignment + control group | Built, with console create/start/stop/results | Harness (phase 2); UI tsc/eslint only |
| Owner Console Notification Center | Built (overview, campaigns, templates, experiments, controls) | tsc/eslint/tests; not browser-tested |
| Goal milestones (25/50/75/90/100) | Built | Harness |
| Life After *182# | Wording decided and enforced (no observation claims); copy: "No more long USSD process" (accurate: the app prepares the code, the user approves with a PIN). No longer needs `capability.mobile_money_pay` | Template and campaign still need two-person approval and native Kinyarwanda review |
| Money Moments, Fold Says | Draft only | Never auto-active; need approval |
| Kinyarwanda copy | Drafts, **unreviewed** | `kinyarwanda-review.md` is the reviewer packet; needs a native speaker |
| Activation / inactivity (audiences `not_activated`, `inactive_14d/30d`) | Built as DRAFT campaigns `first_steps`, `we_miss_you` | Harness; calm tone enforced by test; audience is editable on drafts in the console |
| Report-ready (`report.ready` on statement generating→ready) | Built | Harness |
| Spending-change check-in (`spending_changes`, audience `spending_up`) | Built as a DRAFT campaign | Harness; thresholds decided (+30% and +RWF 10,000 over 4-week average, thin data excluded); copy has no figures |
| Trial notices (7/3/1 days, ended) | Built, dark (`subscription_notifications` control) | Harness; driven by `workspace_plans.trial_ends_at` |
| Subscription billing notices (renewal, payment failure, cancel, price change, plan change) | Built; plan change fires automatically, the rest via `notify_subscription_event()` | Harness; **no billing provider calls it yet** |
| Additional security-event producers | **Not built** | Existing producers untouched |
| Real-device push test | **Not done** | `device-test-plan.md`; needs FCM/APNs credentials and staging |
| Cron jobs | Written, **not applied** | `supabase/scheduling/`; apply manually after review |
| Email engagement channel | Reuses existing outbox | Not exercised end to end |
| SMS | Off by design | Needs approval |
| Analytics | Overview counts only | No funnel/engagement-rate views |
| Erasure | Covered | Harness |

## Safety properties
- Playful/Fold copy only on `engagement.campaign` rows with explicit metadata;
  security, payment-failure and billing paths never use it.
- Destinations are logical keys, not URLs; URLs are rejected on save.
- Money amounts cannot be embedded in templates.
- No legal-compliance claim is made by this work.

## Before any rollout
1. Run the harness on merged main (migration version collisions).
2. Apply migrations through the normal pipeline; leave controls off.
3. Native review of Kinyarwanda copy; owner approves templates (four-eyes).
4. Decide USSD wording, then enable `capability.mobile_money_pay`.
5. Apply `supabase/scheduling/activate_engagement_campaigns.sql` only when ready.
6. Real-device push test once credentials exist.
