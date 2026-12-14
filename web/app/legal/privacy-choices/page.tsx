import type { Metadata } from "next";
import Link from "next/link";

import { OneLedgerLogo } from "../../../components/brand/OneLedgerLogo";
import { COMPANY_LINE } from "../../../shared/company";

export const metadata: Metadata = {
  title: "Privacy choices | OneLedger",
  description: "How to export your OneLedger data and submit privacy requests.",
};

const heading = "text-base font-semibold text-text-primary";
const link = "underline underline-offset-2";

export default function PrivacyChoicesPage() {
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-12 text-sm leading-relaxed text-text-primary">
      <header className="flex flex-col gap-3">
        <OneLedgerLogo height={32} />
        <h1 className="text-xl font-semibold">Privacy choices</h1>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className={heading}>Export your data</h2>
        <p>
          Sign in to OneLedger, open{" "}
          <Link className={link} href="/settings/privacy/data">
            Your data &amp; account
          </Link>
          , and choose Export your data.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={heading}>Request account deletion or other changes</h2>
        <p>
          To request account deletion, access to other information we hold,
          or a correction, email{" "}
          <a className={link} href="mailto:privacy@cybersafehills.com">
            privacy@cybersafehills.com
          </a>
          . If possible, write from the email address associated with your
          OneLedger account.
        </p>
      </section>

      <p>
        Read the <Link className={link} href="/legal/privacy">Privacy Policy</Link>{" "}
        for details about how OneLedger handles your data.
      </p>
      <p className="text-text-muted">{COMPANY_LINE}</p>
    </article>
  );
}
