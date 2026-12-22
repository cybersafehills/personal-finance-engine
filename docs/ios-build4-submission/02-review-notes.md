# Review notes

Paste [paste/review-notes.txt](paste/review-notes.txt) into App Review Information > Notes.
Apple's limit is 4,000 bytes.

## Fill in first

| Where | What | Who |
|---|---|---|
| Sign-in field: user name | ______________________ | Owner |
| Sign-in field: password | Type it straight into App Store Connect. **Never write it here** | Owner |
| `[SELLER NAME]` | The name on the developer account | Owner |
| `[RELATIONSHIP ...]` | One true sentence, checked by the lawyer if possible | Owner |
| `[CONFIRM EACH ...]` | Keep only what is really off, and remove the brackets | Owner, with whoever reads the live switches |
| `[NAME, PHONE, EMAIL]` | Someone who can answer during review | Owner |

Then run `node docs/ios-build4-submission/check-lengths.mjs --final`.

## Add only if Invite friends is on

> INVITE FRIENDS
> More > Invite friends. A new customer can say who invited them, and both can get the free
> reward shown on that screen. It cannot be bought and does not replace the subscriptions.

## Check each sentence on Build 4

| Sentence | How to check | Test |
|---|---|---|
| No code is needed to sign in | Clean install, type the exact details | MT-03 |
| Purchases work in both Spaces | Both are on the sandbox list | MT-10, MT-11 |
| One Apple Account, one plan | Buy in Demo Personal, then try Business with the same account: it is refused before Apple's sheet | MT-11 |
| Widgets and phrases show no amounts, except Left to spend | Look at each | MT-19, MT-20 |
| The amount is hidden while locked | Lock the iPhone and look | MT-20 |
| Unrecognised messages are not stored | `capture/handler.ts`: "turned away, not stored" | - |
| Deletion takes 30 days and can be cancelled | Do it on a throwaway account | MT-23 |

If MT-19 or MT-20 fails and the build ships without widgets, delete that section.

## Two points about the wording

- The iPhone automation matches any message that contains "RWF", not only MoMo ones. The
  notes say so, because the reviewer will see it in the setup.
- The seller is an individual while the company runs the service. Apple's rules 3.2.1(viii)
  and 5.1.1(ix) prefer the company as seller for regulated services. The notes say plainly
  that OneLedger holds and moves no money. Apple decides.
