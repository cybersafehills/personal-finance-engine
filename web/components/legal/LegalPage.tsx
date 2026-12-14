import { OneLedgerLogo } from "../brand/OneLedgerLogo";

export const legalBody = "text-sm leading-relaxed text-text-primary";
export const legalList =
  "flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-text-primary";
export const legalLink = "text-text-primary underline";

export function PrivacyEmail() {
  return (
    <a className={legalLink} href="mailto:privacy@cybersafehills.com">
      privacy@cybersafehills.com
    </a>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

export function LegalPage(
  { title, updated, children }: { title: string; updated: string; children: React.ReactNode },
) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-12">
      <header className="flex flex-col gap-3">
        <OneLedgerLogo height={32} />
        <h1 className="text-xl font-semibold text-text-primary">{title}</h1>
        <p className="text-sm text-text-muted">Last updated: {updated}</p>
      </header>
      {children}
    </div>
  );
}
