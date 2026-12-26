# iOS 1.0.0 (6)

Contents since Build 5 (`ios-1.0.0-5`): pull requests 550, 551, 552, 554 and 555, and this one (build number and records). 552 and 554 each add a database update; both are live in production (554's checked on 2026-12-26).

- **Tests start again.** The two passes on Build 5, N-08 and MT-03, do not count for Build 6. The sheet is [report 6 for Build 5](../ios-build5-certification/6-test-and-submission-plan.md).
- **N-08 changes:** Allow alone now saves. Quit and reopen: it must still be on.
- **New to test:** Minimal stays Minimal after more than 5 minutes away; the sent card closes after 30 seconds; Government services, Pay (suggested amounts), eKash and Save on, each on a real iPhone, in English and French, and on a small screen.
- **New from 554, to test on a real iPhone:** Add wallet; save a bank number and pick it when sending; the bank balance pop-up; the plan message beside the button with See plans; a bank text recorded in the right wallet. Free allows one wallet, so adding a bank needs Personal or higher.
- **Not in this branch yet:** pull request 556 (more bank messages), merged to main after 554.
- **Not dialled on a real network:** the Irembo bill codes, MTN `*182*3*7*<bill>#` and Airtel `*182*4*5*1*<bill>#`.
- **Store pictures** show Build 5. Compare Minimal Home, the amount page (it has a new row of amounts) and Activity with Build 6 before submitting.
- **Not submitted for App Review.**
