# 7. Public launch

**NO-GO — PUBLIC LAUNCH.** Build 6 is not tested or approved by Apple. These points are separate from App Review.

| Area | Found | State | Before release |
|---|---|---|---|
| Database, website, console, jobs | All running; 21 jobs succeed | READY | Nothing |
| Backups | One encrypted file from 7 December. `scripts/backup-and-verify.sh` gives that name only after its local restore test passes, but no report of the run was kept | NOT PROVEN | Owner runs the script again. On 27 December it stopped three times: the database password was refused |
| Crash and error reports | Apple's own reports only. Sentry is in the code but off; PostHog was not found in use | WEAK | Look at Apple's crash page daily in week one, or accept Sentry |
| Uptime alert | Set for every 5 minutes. GitHub ran it 6.5 hours apart on 27 December | WEAK | Use an outside monitor; prove one alert |
| Support | Help page opens; support in the app is on | NOT PROVEN | MT-30: send a request, get an answer |
| Account deletion, privacy requests | Built; never done for real | NOT PROVEN | MT-23, then follow it to the end. Do not shorten the 30 days |
| Subscription upkeep | Test expiry and renewal handled | READY | Nothing |
| Phone alerts | Live; one real alert, on Build 3 | NOT PROVEN | MT-18 |
| Who acts when something breaks | One person; no written plan found | WEAK | One page: who, how, how to switch things off |
| Dial-code safety in the console | B4-14 | OPEN | Database update |
| Bank payments kept as one | B6-02; fix in PR #562, not merged | OPEN | Owner's yes to merge and deploy |

## Commercial

| Item | State | Launch day |
|---|---|---|
| Public website | Early-access pages; prices hidden, by the owner's choice | Decide when prices return |
| New website accounts | Held: the launch switch is off, read live 27 December | Turn it on in the console: Platform > Launch |
| App accounts | Not held. Testers and Apple can make one and use it. A person held on the website cannot sign in to the app | Send the opening emails from the same page |
| Subscriptions | Not approved by Apple yet | They must be approved with 1.0 |
| Countries | One | Keep |
| Release after approval | Manual | The owner presses it |
| Privacy, Terms, Choices, Help | All open | Nothing |

Order on the day: Apple approves; the owner says yes; release; check one real download and one purchase; turn on the launch switch and send the opening emails ([runbook](../prelaunch-opening-runbook.md)); prices and messages.

**Must be done before release:** a restore, an alert that arrives, one deletion followed to its end, B4-14, B6-02, a one-page plan for faults. **Good to have:** Sentry, prices, launch messages. **Later:** the P3 list.
