import Link from "next/link";
import type { QuickContact } from "../../lib/home/quick-contacts";
import { quickContactHref } from "../../lib/home/quick-contacts";

// Tap a person to open a payment with them filled in. The first tile records a
// transaction by hand. Nothing is sent from Home.

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /\p{L}/u.test(w));
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "#";
}

const TILE = "flex w-[4.5rem] shrink-0 flex-col items-center gap-1.5 rounded-control py-1 text-center";
const DISC = "flex h-14 w-14 items-center justify-center rounded-full text-sm font-semibold";

export function QuickTransfer({ contacts }: { contacts: QuickContact[] }) {
  return (
    <section aria-label="Quick transfer">
      <h2 className="mb-2 text-base font-semibold text-text-primary">Quick transfer</h2>
      <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <li>
          <Link href="/transactions/new" aria-label="Add transaction" className={TILE}>
            <span className={`${DISC} border border-dashed border-border-strong bg-surface text-accent`}>
              <span aria-hidden="true" className="text-2xl leading-none">+</span>
            </span>
            <span className="w-full truncate text-xs text-text-secondary">Record</span>
          </Link>
        </li>
        {contacts.map((c) => (
          <li key={c.key}>
            <Link href={quickContactHref(c)} aria-label={`Pay ${c.name}`} className={TILE}>
              <span aria-hidden="true" className={`${DISC} bg-accent-bg text-accent`}>
                {initials(c.name)}
              </span>
              <span className="w-full truncate text-xs text-text-secondary">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
