# Real-device push test plan

Nothing in this repo has been tested against a real phone or push provider. This
is the checklist to do that, in order, on a **staging** project, before the
`engagement_push` control is ever switched on in production.

## Prerequisites (owner actions, not done here)
- FCM (Android) and APNs (iOS) credentials configured for the push service.
- `PUSH_NOTIFICATIONS_ENABLED=true` on `send-push-notifications` in staging.
- A staging build of the mobile app installed on one Android and one iPhone.
- Two test accounts: A (opted in to tips and push) and B (opted out).

## Steps
| # | Step | Expected | Result |
| --- | --- | --- | --- |
| 1 | Enable phone alerts on device A | Permission asked only now; device row appears | |
| 2 | Send a transactional alert (large payment) | Arrives; ignores quiet hours | |
| 3 | Lock-screen detail = Private | Shows only "You have a notification" | |
| 4 | Lock-screen detail = Standard | Topic only, no amounts/names | |
| 5 | Lock-screen detail = Detailed | Full text | |
| 6 | Turn on tips + tips-to-phone; run one approved campaign | Arrives inside the send window, outside quiet hours | |
| 7 | Run the same campaign again | Nothing new (cap/dedupe) | |
| 8 | Move quiet hours around "now" | Optional push waits; transactional still arrives | |
| 9 | Device B (opted out) | Receives no optional push | |
| 10 | Tap a campaign notification | Opens the logical destination, not a URL | |
| 11 | Revoke the OS permission, send | No crash; device marked invalid after provider error | |
| 12 | Console kill switch OFF | No new optional notifications | |

Record any deviation as a bug before widening anything. Provider acceptance is
not device delivery: confirm on the handset.
