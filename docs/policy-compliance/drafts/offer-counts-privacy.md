# Privacy wording for anonymous offer counts

**Draft for legal review, 20 December 2026. Not applied.** Apply it as step 1 of
[`docs/partner-offer-counts.md`](../../partner-offer-counts.md), and only then turn counting on.
It is kept out of the code on purpose: the website and the app publish the policy on their next
deploy, and the App Privacy answers and App Review notes still say offers are not counted.

## Privacy policy, "Sponsored offers" section

File: `web/components/legal/PrivacyPolicy.tsx`. Then run `node scripts/legal-content.js` in
`oneledger-mobile` to regenerate the app's copy, and set `PRIVACY_LAST_UPDATED` to the publishing date.

Replace:

> The apps may show clearly labelled offers from other companies. They are not chosen using your
> financial records, and we do not send the company anything about you or record whether you saw or
> tapped an offer. If you open one, the company's own site and privacy policy apply.

With:

> The apps may show clearly labelled offers from other companies. They are not chosen using your
> financial records, and we do not send the company anything about you. To show companies how their
> offers did, we count, for each offer and each day, how many times it was shown, opened and followed
> to the company's site. These are totals only: we do not store them with your account or your device,
> and we may share them with the company. If you open an offer, the company's own site and privacy
> policy apply.

The sentence "We do not sell your information, and we do not share it for advertising or track you
across other companies' apps or websites" stays: it is still true.

## Questions for legal

- Is "we do not store them with your account or your device" accurate given the hosting provider's
  request logs? The counting call is a signed-in request; the database keeps only the totals.
- Rwanda Law 058/2021: confirm aggregate counts with no identifier are outside "personal data".
