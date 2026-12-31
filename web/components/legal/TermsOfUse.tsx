import Link from "next/link";

import { COMPANY_NAME, CONTACT_EMAIL } from "../../shared/company";
import { LegalPage, LegalSection, legalBody, legalLink, legalList } from "./LegalPage";

// The Terms of Use, at /legal/terms. The app shows its own copy of this text: after an edit here, run
// `node scripts/legal-content.js` in oneledger-mobile (a mobile test fails until you do).
// It states what the product does today and nothing more. Provisions that need the owner or a
// lawyer (liability, governing law, suspension, the company's registered address) are NOT
// invented here: they are listed in docs/billing/owner-decisions.md and
// docs/policy-compliance/drafts/legal-review-brief.md and added only once approved.
// Subscription wording must stay true to what billing does (docs/billing/subscription-group.md).

export const TERMS_LAST_UPDATED = "31 December 2026";

export function TermsOfUse() {
  return (
    <LegalPage title="OneLedger Terms of Use" updated={TERMS_LAST_UPDATED}>
      <p className={legalBody}>
        OneLedger is provided by {COMPANY_NAME} (&ldquo;we&rdquo;). These terms cover the website, the web app and the
        iPhone and Android apps. How we handle your information is in the{" "}
        <Link className={legalLink} href="/legal/privacy">Privacy Policy</Link>.
      </p>

      <LegalSection title="What OneLedger does">
        <p className={legalBody}>
          OneLedger keeps financial records that you enter, import or capture, and shows budgets and reports. It
          prepares payments, for example a code for your phone to dial. It does not hold your money, and it does not
          authorise, send or guarantee any payment. Your mobile-money or bank provider does that.
        </p>
      </LegalSection>

      <LegalSection title="Information, not advice">
        <p className={legalBody}>
          Insights, forecasts and any AI commentary are information only. They are not financial, tax or legal advice,
          and they can be incomplete or wrong. Capture and import can miss or misread entries, so check them against
          your provider&rsquo;s own records.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <ul className={legalList}>
          <li>Give a working email address, keep your sign-in details safe, and tell us about use you did not allow.</li>
          <li>Your records remain yours. You let us process them to provide the service.</li>
          <li>
            In a shared Space, members see what you share according to their role. Share only with people you trust,
            and only information you may share.
          </li>
          <li>Do not use OneLedger unlawfully, to reach other people&rsquo;s data, or to capture messages from a phone that is not yours.</li>
          <li>You can delete your account in the app. Deletion is scheduled for 30 days later and you can cancel it in that time.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Plans and subscriptions">
        <ul className={legalList}>
          <li>
            OneLedger has Free, Personal, Personal Plus and Business plans. A paid plan belongs to one Space. New paid plans are offered monthly or yearly.
            Business is for an Organization Space. Personal Plus is for a Personal or Household Space.
          </li>
          <li>
            <strong>Where to buy.</strong> Some versions of the app do not sell plans. Where yours does, it shows the
            plans and the price before you confirm. Plans cannot be bought on the website. A paid plan covers its Space
            on every device where you sign in.
          </li>
          <li>
            <strong>On iPhone and iPad</strong> you subscribe with an In-App Purchase. The price, in your local
            currency, is the one the App Store shows you before you confirm. Payment is charged to your Apple Account
            when you confirm.
          </li>
          <li>
            <strong>Renewal.</strong> A subscription renews by itself for the same period at the price shown, unless you
            cancel at least 24 hours before the current period ends. You can manage or cancel it in Settings, your
            name, then Subscriptions, or from Plan &amp; billing in the app.
          </li>
          <li>
            <strong>Free trial.</strong> Personal, Personal Plus and Business offer a 7-day free trial to people who have not had one.
            Apple decides if you are eligible: it allows one introductory offer per Apple Account for these plans, so
            switching between them does not start a second trial. When the trial ends, the price shown at sign-up is
            charged and the plan renews until you cancel.
          </li>
          <li>
            <strong>Changing plan.</strong> Moving to a higher plan takes effect straight away, and Apple credits the
            unused time of the plan you leave. Moving to a lower plan takes effect when the current period ends.
          </li>
          <li>
            <strong>One Apple Account, one paid Space.</strong> An Apple Account can pay for one OneLedger Space at a
            time. To use it for another Space, end the first subscription.
          </li>
          <li>
            <strong>Refunds</strong> for App Store purchases are handled by Apple under its rules. Ask at{" "}
            <a className={legalLink} href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>. If Apple
            refunds or revokes a purchase, the plan ends.
          </li>
          <li>
            <strong>Restore.</strong> Use Restore Purchases in Plan &amp; billing to reconnect a subscription after you
            reinstall the app or change phone.
          </li>
          <li>
            <strong>Deleting the app or your OneLedger account does not cancel a subscription.</strong> Cancel it with
            Apple first.
          </li>
          <li>When a plan ends, you keep your records and can still export them. Some plan limits then apply to new items.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Apple">
        <p className={legalBody}>
          For the iPhone app, Apple&rsquo;s standard licence terms for licensed applications also apply. Apple is not a
          party to these terms, and is not responsible for the app or for support. We are.
        </p>
      </LegalSection>

      <LegalSection title="Third parties">
        <p className={legalBody}>
          Banks, mobile-money providers, merchants and linked services have their own terms. An offer that is marked as
          sponsored is not a recommendation.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p className={legalBody}>
          We will tell you about important changes to these terms. Questions: <a className={legalLink} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
