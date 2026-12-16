"use client";

import { BANK_CHOICES, walletLogo } from "../../shared/institutions";
import { ProviderLogo } from "../brand/ProviderLogo";

/**
 * Pick your bank by its logo when adding a bank wallet. It only fills in the
 * name, which stays editable and is what is saved.
 */
export function BankPicker({ name, onPick }: { name: string; onPick: (name: string) => void }) {
  const picked = walletLogo("bank", name);
  return (
    <fieldset>
      <legend className="text-xs font-medium text-text-secondary">Your bank</legend>
      <div className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-1">
        {BANK_CHOICES.map((b) => (
          <button
            key={b.key}
            type="button"
            aria-pressed={picked === b.key}
            onClick={() => onPick(b.name)}
            className="flex flex-col items-center gap-1.5 rounded-control border border-transparent px-1 py-2 text-center text-xs leading-tight text-text-secondary hover:bg-background aria-pressed:border-accent aria-pressed:text-text-primary"
          >
            <ProviderLogo logo={b.key} name={b.name} />
            {b.name}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-text-muted">Not listed? Type its name instead.</p>
    </fieldset>
  );
}
