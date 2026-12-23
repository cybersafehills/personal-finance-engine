# iOS 1.0.0 (4): what to enter in App Store Connect

Prepared 22 December 2026 from commit `b3b51995` and Apple's pages read the same day.
**Nothing here has been entered, sent or submitted.** The App Store Connect facts come from
the 22 December audit. The code has fixes on the way, so re-check anything they touch.

| Step | File | Needs Build 4 |
|---|---|---|
| 1. Demo account and sandbox list | [05-reviewer-data.md](05-reviewer-data.md) | No |
| 2. iPhone tests | [07-iphone-tests.md](07-iphone-tests.md) | Yes |
| 3. Screenshots | [06-screenshots.md](06-screenshots.md) | Yes |
| 4. Subscriptions | [04-products.md](04-products.md) | Pictures only |
| 5. Listing | [01-listing.md](01-listing.md) | No |
| 6. App Privacy | [03-app-privacy.md](03-app-privacy.md) | Publish with Build 4 |
| 7. Review notes | [02-review-notes.md](02-review-notes.md) | Read them against the build |

The texts to paste are in [paste/](paste/). Check them with
`node docs/ios-build4-submission/check-lengths.mjs`, and with `--final` once the blanks are
filled.

## Last steps

- [ ] On version 1.0.0, remove build 2 (expired) and select **1.0.0 (4)**. Read the number
      back and match it to the signed-off commit.
- [ ] Attach the six subscriptions to the version. Leave both weekly ones out.
- [ ] Keep the release setting on **Manual**.
- [ ] Encryption answer: the owner confirms it.
- [ ] Reload every page and read it back.
- [ ] Submit. This is the owner's decision.

## Questions only the owner can answer

1. How is the individual seller related to CyberSafeHills & Partners Ltd? One sentence goes
   in the notes. Legal advice on Apple's rule 3.2.1(viii) is still open.
2. Is each feature under "Off in this version" really off on the live service?
3. Is Invite friends on? If so, add the extra paragraph in [02](02-review-notes.md).
4. Does "Other User Content" belong in App Privacy? See [03](03-app-privacy.md).

## Timing risk

A subscription bought in a TestFlight build renews **once a day**, whatever its length
([Apple](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testing-subscriptions-and-in-app-purchases-in-testflight/)).
MT-13 waits for a cancelled plan to end, so it can take about a day. Buy first thing on
23 December to have the result on the 24th.
