"use client";

import { useState } from "react";
import { groupProviders, providerLogo, shortProviderName } from "../../shared/institutions";
import { ProviderLogo } from "../brand/ProviderLogo";
import { messages } from "../../lib/ussd/messages";

const t = messages().ussd;

type Provider = { slug: string; display_name: string };

/**
 * "Who do you want to use?" by logo. A single sideways row to start with, so the
 * services below stay in view; "See all" opens every provider under headings.
 */
export function ProviderPicker({ providers, onPick }: { providers: Provider[]; onPick: (slug: string) => void }) {
  const [all, setAll] = useState(false);
  if (providers.length === 0) return null;
  const groups = groupProviders(providers, (p) => p.slug);

  return (
    <section aria-label={t.providerPickerTitle}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-text-secondary">{t.providerPickerTitle}</h2>
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="min-h-11 text-sm font-medium text-accent hover:underline"
        >
          {all ? t.providerShowLess : t.providerShowAll}
        </button>
      </div>
      {all
        ? (
          <div className="flex flex-col gap-4">
            {groups.map((g) => (
              <div key={g.id}>
                <h3 className="mb-1 text-xs font-medium text-text-muted">{g.label}</h3>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-1">
                  {g.providers.map((p) => <Tile key={p.slug} provider={p} onPick={onPick} />)}
                </ul>
              </div>
            ))}
          </div>
        )
        : (
          <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {groups.flatMap((g) => g.providers).map((p) => <Tile key={p.slug} provider={p} onPick={onPick} />)}
          </ul>
        )}
    </section>
  );
}

function Tile({ provider, onPick }: { provider: Provider; onPick: (slug: string) => void }) {
  return (
    <li className="w-20 shrink-0 justify-self-center">
      <button
        type="button"
        aria-label={provider.display_name}
        onClick={() => onPick(provider.slug)}
        className="flex h-full w-full flex-col items-center gap-1.5 rounded-control px-1 py-2 text-center hover:bg-background"
      >
        <ProviderLogo logo={providerLogo(provider.slug)} name={provider.display_name} size={52} />
        <span className="line-clamp-3 text-xs leading-tight text-text-secondary">
          {shortProviderName(provider.display_name)}
        </span>
      </button>
    </li>
  );
}
