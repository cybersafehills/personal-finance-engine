import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { publicSupportEmail } from "../../../lib/support/public-contact";
import { SUPPORT_BRAND } from "../../../lib/support/model";

// Public Support page (the App Store "Support URL"). Reachable without signing
// in, so someone locked out of their account can still reach us. It exists only
// once the owner has verified a monitored @cybersafehills.com mailbox and set
// SUPPORT_PUBLIC_EMAIL; before that it is a 404 rather than a page with no way
// to get in touch.

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `${SUPPORT_BRAND}`,
  description: "How to contact OneLedger Support.",
};

export default function PublicSupportPage() {
  const email = publicSupportEmail(process.env.SUPPORT_PUBLIC_EMAIL);
  if (!email) notFound();
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-12 text-sm leading-relaxed text-text-primary">
      <h1 className="text-xl font-semibold">{SUPPORT_BRAND}</h1>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">If you can sign in</h2>
        <p>Open Settings, then Help &amp; support, and start a request. You can follow the reply there.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">If you can’t sign in</h2>
        <p>
          Email <a className="underline underline-offset-2" href={`mailto:${email}`}>{email}</a>. Tell us what happened and the email address on your account.
        </p>
        <p>
          Please don’t send passwords, PINs, verification codes, or full card or account numbers. We will never ask for them.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Privacy requests</h2>
        <p>
          To export or delete your data, see <Link className="underline underline-offset-2" href="/legal/privacy-choices">privacy choices</Link>.
        </p>
      </section>
    </article>
  );
}
