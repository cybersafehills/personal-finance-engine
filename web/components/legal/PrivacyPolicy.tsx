import Link from "next/link";

import { COMPANY_LINE } from "../../shared/company";
import { LegalPage, LegalSection, legalList, legalBody, legalLink, PrivacyEmail } from "./LegalPage";

// The privacy policy for the OneLedger website, web app and phone apps.
// Rendered at /legal/privacy (canonical) and /legal/android-privacy (the URL
// given to the Play Console for me.oneledger.companion). This component is the
// source of truth for the wording; docs/policy-compliance/ maps it to the
// store forms. Change what is collected => change this text in the same PR.

export const PRIVACY_LAST_UPDATED = "31 December 2026";

export function PrivacyPolicy() {
  return (
    <LegalPage title="OneLedger Privacy Policy" updated={PRIVACY_LAST_UPDATED}>
      <p className={legalBody}>
        OneLedger is a personal and household finance companion operated by
        CyberSafeHills &amp; Partners Ltd (&ldquo;we&rdquo;), which decides how
        your information is used. This policy covers the public website, the web
        app, the iPhone app (<code>me.oneledger.app</code>) and the Android app (
        <code>me.oneledger.companion</code>).
      </p>
      <p className={legalBody}>
        OneLedger keeps records and helps you prepare payments. It does not hold
        your money, and it does not authorise or send a payment for you.
      </p>

      <LegalSection title="Information we collect">
        <ul className={legalList}>
          <li>
            <strong>Account:</strong> your email address, password (stored only
            in protected form), two-step verification settings, display name,
            preferences, the avatar or sticker you choose and, if you add one, a
            profile photo.
          </li>
          <li>
            <strong>Gender (optional):</strong> in the phone apps you can tell
            us you are male or female, during setup or in Profile, or leave it
            blank. We use it only to choose an automatic avatar and which
            stickers to offer you. We do not use it for pricing, limits, offers
            or eligibility, and it is not shown to other users. You can change
            or clear it in Profile.
          </li>
          <li>
            <strong>Mobile number (optional):</strong> if you add one, we store
            it with your account. Where number verification is available, we
            text a one-time code to the number to check that it is yours, keep
            the numbers you have verified, and use your primary one as a payment
            preference. Verification establishes access to a number at the time
            of the code check. A subsequent successful verification by another
            account can remove a previous association. We do not use it to sign
            in or to read your messages. The number is removed when your account
            is deleted. To prevent SMS abuse and reconcile charges, we retain
            pseudonymous request and delivery records for a limited period,
            including until unresolved charges are reconciled.
          </li>
          <li>
            <strong>Financial records:</strong> wallets and accounts, balances,
            transactions, fees, categories, budgets, goals, bills and statements
            that you enter, import or upload, or that are captured from messages
            as described below.
          </li>
          <li>
            <strong>Payment details:</strong> the people and businesses you pay
            or request money from, such as their name, phone number, bank
            account number, merchant code or meter number, and the drafts and
            requests you create.
          </li>
          <li>
            <strong>App Store subscriptions:</strong> if you subscribe in the
            iPhone app, Apple takes the payment and we do not receive your card
            details. Apple and the app send us a record of the purchase: the
            plan, price, dates, App Store country, Apple&rsquo;s transaction
            numbers, whether you used a free trial, and any renewal,
            cancellation or refund.
          </li>
          <li>
            <strong>Messages:</strong> the full text of mobile-money, bank,
            electricity-token and similar transaction messages sent to OneLedger by Android capture, by your
            iPhone Shortcut or by email to your private import address. Newer
            versions of the Shortcut also send who the message came from.
          </li>
          <li>
            <strong>Devices:</strong> pairing credentials, your phone&rsquo;s
            model when you connect an Android phone for Automatic Tracking and,
            if you turn on alerts, a push token and your phone&rsquo;s platform.
          </li>
          <li>
            <strong>Use of the service:</strong> notifications you have read,
            services you recently used, referrals and suggestions you send us,
            the words you search for in your transactions, which are sent to our
            servers to find them and may remain in technical logs, and technical
            logs needed to run and protect the service.
          </li>
          <li>
            <strong>Setup answers:</strong> what you choose when you set up the
            app, such as what you want to use OneLedger for, your goals, how you
            keep track of money now, the kinds of account you use and the plan
            you prefer. If you came from one of our links, we may record which
            one.
          </li>
          <li>
            <strong>Usage sharing (optional):</strong> if you agree during setup
            or in Settings, we record when you open the app, when you create and
            confirm your account, which setup and plan screens you see, finish,
            skip or close, which version of a screen you were shown, and which
            plan options you choose. We also record that you added your first
            transaction, and that you started a trial or subscription and to
            which plan. This is linked to your account. It does not include the
            details of any transaction, or your balances, messages or contacts.
          </li>
          <li>
            <strong>Error reports:</strong> when the website, the apps or our
            servers hit an error, we may receive a report with the type of
            error, where in our code it happened, the app or browser version and
            the type of phone. It does not include the error&rsquo;s message, the
            address of the page, your name or account, or any of your records.
            Sending it uses your internet connection, so the provider&rsquo;s
            servers see your IP address; we ask them not to store it.
          </li>
          <li>
            <strong>Google software on Android:</strong> the Android app includes
            Google software that delivers alerts and reads codes and posters. It
            sends Google technical data, such as an identifier for this
            installation of the app, your phone&rsquo;s model and software
            version, the app version, how fast scanning worked and any error
            codes. Google uses it to deliver alerts and to check and improve its
            software. This technical data does not include your financial
            records. The text of an alert also passes through Google, as
            described under Alerts.
          </li>
          <li>
            <strong>Support and waitlist:</strong> what you send us when you ask
            for help, and, if you join the waitlist, your email address and your
            answers to its questions.
          </li>
          <li>
            <strong>Advertising enquiries:</strong> if you ask about advertising
            with us, on the OneLedger or CyberSafeHills website, your company,
            name, email address, type of organisation and whether you want the
            pricing catalogue, plus any phone number, website and message you
            add. If we invite you to prepare an ad, we also keep the text,
            links, logo and images you submit, and our review notes.
          </li>
        </ul>
        <p className={legalBody}>
          Some of this is about other people, for example the sender named in a
          transaction message or a person you save to pay. Only add information
          you are entitled to use.
        </p>
        <p className={legalBody}>
          An email address is required to open an account. Everything else is
          your choice, though a feature cannot work without the information it
          uses.
        </p>
      </LegalSection>

      <LegalSection title="Why we use it">
        <ul className={legalList}>
          <li>To run your account and show your records, budgets and reports.</li>
          <li>To recognise, categorise and match transactions.</li>
          <li>
            To choose an automatic avatar and the stickers we offer you, if you
            give your gender.
          </li>
          <li>To send the alerts and emails you ask for, and account notices.</li>
          <li>To keep the service secure, prevent abuse and fix problems.</li>
          <li>
            To suggest where to start and which plan may suit you, from your
            setup answers.
          </li>
          <li>
            If you agree to usage sharing, to learn how people use setup,
            start keeping records, choose a plan and come back to the app, and
            to improve it.
          </li>
          <li>
            To confirm a subscription with Apple, give the right Space its plan,
            and handle renewals, refunds and payment problems.
          </li>
          <li>
            To answer advertising enquiries, and to prepare, review and show the
            ads companies submit.
          </li>
          <li>To answer you, and to meet legal obligations.</li>
        </ul>
        <p className={legalBody}>
          We rely on your agreement with us to provide the service, on your
          consent for optional features, on our legitimate interest in keeping
          the service safe, and on legal obligations where they apply. You can
          withdraw consent at any time; this does not affect earlier use.
        </p>
        <p className={legalBody}>
          Categories, matching, forecasts and unusual-payment flags are worked
          out automatically and can be wrong. We do not make automated decisions
          that have a legal or similarly significant effect on you.
        </p>
      </LegalSection>

      <LegalSection title="Phone permissions">
        <ul className={legalList}>
          <li>
            <strong>Contacts:</strong> used only when you tap a contact button,
            to choose one person or to open your phone&rsquo;s new-contact form.
            We do not upload your address book. A name or number you then save in
            OneLedger is stored in your account. Android asks for contacts
            permission to read the person you chose.
          </li>
          <li>
            <strong>Camera:</strong> to read payment QR codes and merchant
            posters. Codes and posters are read on your phone, and the photo of a
            poster is deleted afterwards. On Android this uses Google&rsquo;s
            scanning software, described under Google software on Android. The text read from a code or poster may be sent to your
            account to prepare a payment.
          </li>
          <li>
            <strong>Photos:</strong> only the pictures you choose are uploaded:
            your profile photo and, where bills are available, a picture or file
            of a bill.
          </li>
          <li>
            <strong>Face ID, fingerprint or phone passcode:</strong> your phone
            performs the check and tells the app only whether it succeeded. We
            never receive biometric data or your passcode.
          </li>
          <li>
            <strong>Android notification access:</strong> if you turn it on, the
            app checks the notifications that appear on your phone, from any app.
            It looks for money messages: mobile money, bank alerts and
            electricity tokens. The whole text of those messages is sent to your
            account, with the time and the app version. The text can include
            names, phone numbers and your balance. Other notifications are
            discarded on the phone. The app does not read your SMS inbox. To stop
            it, disconnect your phone in the app or turn access off in Android
            settings. Newer versions of the app also stop when you sign out.
          </li>
          <li>
            <strong>iPhone Shortcuts:</strong> iOS does not let the app read your
            messages. If you set up our Shortcut in Apple&rsquo;s Shortcuts app,
            it sends the text of each message containing &ldquo;RWF&rdquo; to
            OneLedger, including one written by a person. Newer versions of the
            Shortcut also send the name or number it came from. We use that only
            to tell which bank or wallet the message is from, and keep that
            result, not the name or number. We keep the messages we recognise as
            money messages in your account and do not keep the others. Delete the Shortcut and its
            automation to stop sending. Where the app offers Disconnect this
            iPhone, it also stops us accepting them.
          </li>
          <li>
            <strong>Alerts:</strong> off until you turn them on. An alert&rsquo;s
            title and text pass through Expo and Apple or Google, and may show on
            your lock screen.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Who can see your information">
        <ul className={legalList}>
          <li>
            <strong>People you share with.</strong> Members of a shared Space can
            see what you share into it, according to their role. They can also
            see the Space&rsquo;s plan, its status and when it ends.
          </li>
          <li>
            <strong>People you send links to.</strong> Anyone with a payment
            request link can see the name and payment destination in it. Anyone
            with a statement&rsquo;s verification code can check that
            statement&rsquo;s details. A profile photo is shown to a recipient
            only if you choose to share it.
          </li>
          <li>
            <strong>Services you connect.</strong> If you set up an export,
            workbook, webhook or API key, we send data where you direct it.
          </li>
          <li>
            <strong>Service providers</strong> who process data for us: Supabase
            (database, sign-in and files), Vercel (web hosting), Resend (email), Pindo
            (text messages in Rwanda: your number and the code), Sentry
            (error reports), and Expo, Apple and Google (alerts and, on Android,
            reading codes and posters).
          </li>
          <li>
            <strong>Apple</strong>, if you subscribe in the iPhone app. Apple
            handles the payment under its own privacy policy. We give Apple a
            random reference so that we can match the purchase to your Space.
          </li>
          <li>
            <strong>An external AI provider</strong> (Anthropic or OpenAI), only
            if you use an AI feature. Report commentary, which you switch on,
            sends the figures and category names in your report. It does not
            send the names of people or businesses you pay, phone numbers or
            message text; a category you named yourself is sent as you wrote
            it. A bill you upload is not sent unless you have agreed to have
            it read this way.
          </li>
          <li>
            <strong>Our authorised staff</strong>, where needed to support you or
            keep the service secure.
          </li>
          <li>
            <strong>Authorities</strong>, where the law requires it.
          </li>
        </ul>
        <p className={legalBody}>
          We do not sell your information, and we do not share it for
          advertising or track you across other companies&rsquo; apps or
          websites.
        </p>
      </LegalSection>

      <LegalSection title="Sponsored offers">
        <p className={legalBody}>
          The apps may show clearly labelled offers from other companies. They
          are not chosen using your financial records, and we do not send the
          company anything about you or record whether you saw or tapped an
          offer. If you open one, the company&rsquo;s own site and privacy
          policy apply.
        </p>
      </LegalSection>

      <LegalSection title="Cookies and storage on your device">
        <p className={legalBody}>
          The web app uses cookies needed to sign you in, keep you signed in,
          remember your chosen Space and complete sign-up or a connection you
          start. Your browser also remembers a few display choices. The apps keep
          your session in secure storage and may keep an encrypted copy of your
          records on the phone for offline use. On Android, a money message waiting to
          be sent stays in the app&rsquo;s private storage on your phone until it
          is sent. We do not use advertising cookies, and we do not use another
          company&rsquo;s analytics service to follow what you do in OneLedger.
          Google software on Android, described above, sends Google limited
          technical data.
        </p>
      </LegalSection>

      <LegalSection title="Where your information is kept">
        <p className={legalBody}>
          Our database, files and web hosting are in the United Kingdom, and some
          providers process information in other countries. This means your
          information is transferred outside Rwanda. We encrypt data in transit and limit access by account and
          role.
        </p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p className={legalBody}>
          We keep your account and records, including captured message text,
          until you delete them or your account. Usage sharing records are kept
          until you turn usage sharing off or your account is erased; turning it
          off deletes them. When you ask to delete your
          account, there is a 30-day period in which you can cancel. After that
          we erase the account, your personal records and your uploaded files.
          Records that belong to a shared Space used by others can remain without
          your name on them. If you subscribed through the App Store, we keep
          the payment records after your account is erased, for our accounts and
          to deal with refunds and payment problems. They hold Apple&rsquo;s
          transaction numbers, the plan and dates, but not your name or email
          address. If we could not match a payment, we also keep the record
          Apple sent us. Deleting your account does not cancel the subscription:
          cancel it with Apple, or Apple will keep charging you and sending us
          records of it. We may keep a record that an account was deleted,
          the reason you gave, support correspondence, and anything the law
          requires us to keep. Copies can remain in our providers&rsquo; backups
          until they are overwritten.
        </p>
        <p className={legalBody}>
          We keep advertising enquiries while we deal with them and for as long
          as we need a record of our dealings with you. You can ask us to delete
          yours sooner. Images uploaded for an ad are stored at public web
          addresses, so please do not include anything confidential.
        </p>
      </LegalSection>

      <LegalSection title="Your choices and rights">
        <p className={legalBody}>
          You can ask to see, correct, export, delete or restrict your
          information, object to a use of it, or withdraw consent. See{" "}
          <Link className={legalLink} href="/legal/privacy-choices">
            Privacy choices and account deletion
          </Link>
          . We respond within 30 days. You may also complain to
          Rwanda&rsquo;s data protection supervisory authority (
          <a className={legalLink} href="https://dpo.gov.rw/">dpo.gov.rw</a>).
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p className={legalBody}>
          OneLedger is not directed to children and is intended for account
          holders aged 16 or older.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p className={legalBody}>
          We will update the date above when this policy changes.
        </p>
        <p className={legalBody}>{COMPANY_LINE}</p>
        <p className={legalBody}>
          Privacy questions: <PrivacyEmail /> or +250 780 573 077
        </p>
      </LegalSection>
    </LegalPage>
  );
}
