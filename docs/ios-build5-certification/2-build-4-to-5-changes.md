# 2. Build 4 to Build 5

From `8f5dbb42` (tag `ios-1.0.0-4`) to `6427129c`: 85 files, four merges. Build 5 adds only the build number.

| Change | Commit or PR | Build 4 | Now | Risk | Retest |
|---|---|---|---|---|---|
| Minimum age | #548 `d0481aad` | 18 | 16, in the app and on the website | Low | N-11 |
| AI Insights asks first and names Anthropic | #545 `18037286` | Did not ask | Asks; the server refuses without a yes | Low | N-08, V-05 |
| Return to Home after a payment | #545 | Stayed on Pay | Home shows waiting, received or failed. It never claims a payment was sent | Medium | N-09, MT-17 |
| Newer MTN wording | #545 | Some messages not read | Read | Medium | MT-16 |
| Reworded MTN, Airtel Money and bank messages | #546 `10f7abe6` | MTN only | Three kinds; needs a matching wallet | Medium | N-12 |
| Unsure messages are asked about | #547 `6427129c` | Waited unseen | Red row on Home; not counted until answered | Medium | N-10 |
| Privacy manifest | #545 | 14 data types | 15: Other User Content added | Low | Inspect Build 5 |
| Build number | this branch | 4 | 5 | None | Inspect Build 5 |

**iPhone native code, libraries and widgets did not change.** Database updates `20270417000000` and `20270418000000` are already live and work with Build 4.

## Sorting of unmerged work

| Work | Class |
|---|---|
| Build number, this report | READY TO MERGE |
| Edits to `docs/ios-build4-submission/` in the Build 4 session, not saved to Git | FIX THEN MERGE, by that session. It holds the most recent App Store text |
| #531 launch switch | ALREADY INCLUDED through #536 |
| #487 three plans | SUPERSEDED by #494, unless the owner now wants three plans |
| #400, #409, #413, #422 to #426, #428 | ALREADY INCLUDED, by the 23 December review |
| `fix/b4-09-accessibility`, `check/b4-large-text` | INCOMPLETE; after 1.0 |
| #445, #359, #352 to #356, #435; #290, #309, #312, #315, #316, #318 to #324, #332, #333 | POST-1.0 |
| Minimal theme, dismissable banners, unified revenue branches | POST-1.0 |
| Three or four plans | OWNER DECISION REQUIRED |

Nothing needed for 1.0 was found left behind. No other session's work was changed.

**Freeze:** after the merge, only a fix for a P0 or P1 finding goes into 1.0.
