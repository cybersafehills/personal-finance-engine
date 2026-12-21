# Anonymous offer counts

Partners need to know how their offers did. OneLedger counts, for each sponsored offer, each place it
appears and each day:

| Number | Counted when |
|---|---|
| **Shown** | The offer is in a placement on the screen in front, or listed on Offers & partners (including further down the list). Once per offer and place per Kigali day while the app stays open, so a carousel coming round again is not a new view; reopening the app the same day can count it again |
| **Opened** | Someone taps the offer and its sheet opens |
| **Tapped through** | Someone taps the brand's Visit, Website or Get the app button and the link opens |

These are totals only. Nothing about the person, the account, the device or the session is stored with
them, the app keeps nothing on the phone except numbers waiting to be sent, and offers are still not chosen
from anyone's records. Links still carry no identifier.

Counting is **OFF** until the Platform Owner turns it on, and it only runs while delivery is on too.

## Before turning it on

Do these in order. Counting must not start while any public statement still says offers are not counted.

1. **Legal review** of the wording in `docs/policy-compliance/drafts/offer-counts-privacy.md`. Apply it to
   the privacy policy (website, then regenerate the app copy), and deploy the website so `/legal/privacy`
   shows it. The published policy still says offers are not counted until you do.
2. **App Store Connect → App Privacy:** add **Advertising Data**, *Not linked to you*, *Not used for
   tracking*. Purposes to confirm with legal: **Analytics** and **Third-Party Advertising** (the totals help
   sell and report on third-party offers). Update `docs/policy-compliance/app-store-connect-review.md`.
3. **Google Play → Data safety:** the same. Collected, not shared as personal data (only totals reach the
   partner), purpose Analytics and Advertising or marketing.
4. **App Review notes:** replace the OFFERS paragraph in
   `docs/policy-compliance/ios-1.0-store-materials.md` with the new text there, and paste it into the next
   submission. Do not turn counting on while a build is in review with the old text.
5. **Ship an app build** that contains this change. Older builds never send counts, which is safe.
6. Apply migration `20270330000000_partner_offer_counts` (normal Deploy Supabase run on green main) and
   deploy the platform console.
7. Console → Partners & Placements → Placement settings → **Turn counting ON**. The change is audited.

Keep credit and loan offers off until App Review is over, as before.

## Reading the numbers

- **Offer page → Results:** 7, 30 or 90 days, by place, a daily chart, and a plain-text summary to send
  the partner.
- **Partners list:** the 30-day total across all offers.
- Rates are shown against *Shown*. There are no "unique users": nothing identifies a person.
- The partner summary folds places with fewer than 10 views into "Other places", so a tiny number does
  not single out one person's action. The console itself shows every number to staff.
- The figures are **reported by the apps**. Because nothing is tied to a person, the database cannot tell a
  real view from a modified app sending invented numbers. Each call is capped (20 views, 5 opens, 5 taps per
  offer and place, 30 rows) and only live offers are counted. Present the numbers to partners as
  indicative, not audited. If a partner needs verified results, use their own promo code or landing page.

## Turning it off

Console → Placement settings → **Turn counting OFF**. The app stops at its next feed refresh (up to ten
minutes) and drops anything not yet sent. Existing totals stay and remain readable in the console. Turning
delivery off also stops counting.

## The More placement and OneLedger's own promotions

A sixth placement, `more`, puts a banner on the More tab after its first section (hidden while the person is searching).

- Partner offers rotate there like on any other placement, set in Console → Partners & Placements → Placement settings.
- OneLedger's own promotions ("house" promotions) join the same rotation. The first one is **Invite friends**: it appears only while a referral campaign with a reward is running, and it opens the Invite friends screen inside the app.
- House promotions are not advertising. They are labelled "From OneLedger", never "Sponsored", carry no external link, and are never counted (ids starting `house-` are skipped by the app before anything is sent).
- The delivery master switch does not affect them; switching the `more` placement off does hide them.
- The Invite friends screen itself now opens with a giveaway banner: what the friend gets, what the inviter gets, the next bonus and the end date, all read from the running campaign. With no campaign running, the banner is not shown.

Code: `oneledger-mobile/src/features/partners/house.tsx` (promotions and banners), `features/referrals/MorePromo.tsx` (the More banner), `app/(app)/referrals.tsx` (giveaway banner).

## Code map

| Part | Where |
|---|---|
| Tables, switch, counter, console reads | `supabase/migrations/20270330000000_partner_offer_counts.sql` |
| Database tests | `supabase/migrations/tests/run_migration_tests.sh` ("Anonymous offer counts") |
| App counter (batching, once-a-day views, limits) | `oneledger-mobile/src/features/partners/counts.ts`, `offer-counts.ts` |
| Where the app counts | `PartnerOfferCard.tsx` (shown, opened), `OfferActions.tsx` (tapped through), `PartnerPreviewProvider.tsx` (switch, send on background) |
| Console | `platform/app/(console)/platform/partners` (Results card, switch), `platform/lib/console/partner-counts.ts` |
| Privacy wording (draft, not applied) | `docs/policy-compliance/drafts/offer-counts-privacy.md` |
