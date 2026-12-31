import type { Metadata } from "next";
import Link from "next/link";

import {
  LegalPage,
  LegalSection,
  legalBody,
  legalLink,
  legalList,
  PrivacyEmail,
} from "../../../components/legal/LegalPage";
import { COMPANY_LINE } from "../../../shared/company";

// Public page: how to use your privacy rights and delete your account,
// including without the app installed (Google Play account deletion).

export const metadata: Metadata = {
  title: "OneLedger — Privacy choices and account deletion",
  description:
    "How to export or delete your OneLedger account and data, and control optional features.",
  robots: { index: true, follow: true },
};

export default function PrivacyChoicesPage() {
  return (
    <LegalPage title="Privacy choices and account deletion" updated="31 December 2026">
      <LegalSection title="Delete your OneLedger account">
        <ul className={legalList}>
          <li>
            <strong>In the app:</strong> open Settings, then Delete account.
          </li>
          <li>
            <strong>On the web, without the app:</strong>{" "}
            <Link className={legalLink} href="/settings/privacy/data">
              sign in and open Your data &amp; account
            </Link>
            .
          </li>
          <li>
            <strong>If you cannot sign in:</strong> write to <PrivacyEmail />{" "}
            from the email address on the account. We will check that the request
            is yours before acting.
          </li>
          <li>
            <strong>If you subscribed in the iPhone app:</strong> cancel first in
            your iPhone&rsquo;s Settings, under your name, then Subscriptions.
            Deleting your OneLedger account does not cancel it. We keep the
            payment records described in the Privacy Policy.
          </li>
        </ul>
        <p className={legalBody}>
          You have 30 days to cancel. After that the account, your personal
          records and your uploaded files are erased. If you are the only owner
          of a shared Space with other members, or you share an account into one,
          first transfer ownership or stop sharing. Records in a shared Space
          that others use can remain without your name on them.
        </p>
      </LegalSection>

      <LegalSection title="Get a copy of your data">
        <p className={legalBody}>
          In the app or on the web, open Your data and choose Export. The file
          holds your profile, wallets, transactions, budgets, goals, rules,
          people and payment requests. For anything else we hold, such as
          uploaded documents, subscription records or support messages, write to{" "}
          <PrivacyEmail />.
        </p>
      </LegalSection>

      <LegalSection title="Delete some of your data">
        <p className={legalBody}>
          To have particular records deleted without closing your account, write
          to <PrivacyEmail /> from the email address on the account and tell us
          which ones. Removing a transaction in the app takes it out of your
          balance and reports, but keeps it on record so that you can put it
          back.
        </p>
      </LegalSection>

      <LegalSection title="Turn optional features off">
        <ul className={legalList}>
          <li>Phone alerts: in Notifications settings, or your phone&rsquo;s settings.</li>
          <li>Android message capture: disconnect in the app, or remove notification access.</li>
          <li>
            iPhone message capture: delete OneLedger Capture and its automation
            in Apple&rsquo;s Shortcuts app. Where the app offers it, also use
            Disconnect this iPhone, in Automatic Tracking.
          </li>
          <li>
            Usage sharing: in the app, open Settings, then Goals &amp;
            preferences. Turn it off and save. This also deletes what was
            recorded.
          </li>
          <li>Report emails and AI commentary: in Report schedule.</li>
          <li>Camera, contacts and photos: in your phone&rsquo;s settings.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Other requests">
        <p className={legalBody}>
          To correct or restrict information, object to a use of it, or ask a
          question, write to <PrivacyEmail /> or contact us on +250 780 573 077. We respond within 30 days. See the{" "}
          <Link className={legalLink} href="/legal/privacy">Privacy Policy</Link>.
        </p>
        <p className={legalBody}>{COMPANY_LINE}</p>
      </LegalSection>
    </LegalPage>
  );
}
