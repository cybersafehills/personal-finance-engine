# iOS 1.0.0 (6)

Contents since Build 5 (`ios-1.0.0-5`): pull requests 550, 551, 552, 554, 555 and 556, and this one (build number and records). 552 and 554 each add a database update; both are live in production (554's checked on 2026-12-26).

- **Tests start again.** The two passes on Build 5, N-08 and MT-03, do not count for Build 6. The sheet is [report 6 for Build 5](../ios-build5-certification/6-test-and-submission-plan.md).
- **N-08 changes:** Allow alone now saves. Quit and reopen: it must still be on.
- **New to test:** Minimal stays Minimal after more than 5 minutes away; the sent card closes after 30 seconds; Government services, Pay (suggested amounts), eKash and Save on, each on a real iPhone, in English and French, and on a small screen.
- **New from 554, to test on a real iPhone:** Add wallet; save a bank number and pick it when sending; the bank balance pop-up; the plan message beside the button with See plans; a bank text recorded in the right wallet. Free allows one wallet, so adding a bank needs Personal or higher.
- **555** changes the website only; nothing to test on the phone.
- **From 556 (more bank messages):** mostly server code, deployed to production on 2026-12-26. In the app: updated privacy text, and Shortcut 3.3 steps that stay hidden while `EXPO_PUBLIC_SHORTCUT_3_3` is unset. Shortcut 3.3 is not published. The bank wording has not been checked against real bank messages.
- **Every test is NOT RUN for Build 6.**
- **Still to come:** the pre-launch fixes on `claude/app-launch-checklist-57390f`, and anything else the owner names. No tag, build or upload until he says all fixes are in.
- **Not dialled on a real network:** the Irembo bill codes, MTN `*182*3*7*<bill>#` and Airtel `*182*4*5*1*<bill>#`.
- **Store pictures** show Build 5. Compare Minimal Home, the amount page (it has a new row of amounts) and Activity with Build 6 before submitting.
- **Subscription review pictures:** take all six again on Build 6; 554 changed the plans page.
- **App Privacy:** 558 counts trial and subscription starts for people who share usage, so Purchase History now also has Analytics in the app's privacy manifest (owner agreed 2026-12-26). App Store Connect must say the same before submitting; that change is not published. Error reports stay off (`EXPO_PUBLIC_SENTRY_DSN` unset), so Crash Data is not declared.
- **Not submitted for App Review.**
