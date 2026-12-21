"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { providerLogo } from "../../shared/institutions";
import { ProviderLogo } from "../brand/ProviderLogo";
import { ProviderPicker } from "./ProviderPicker";
import { messages } from "../../lib/ussd/messages";
import {
  CATEGORY_LABELS,
  DIRECTORY_CATEGORIES,
  type DirectoryCategory,
} from "../../lib/ussd/categories";

const t = messages().ussd;

/**
 * Search + category + provider filters for the directory. Debounced;
 * writes to the URL query string so the (server-rendered) list stays the
 * source of truth and the state survives a refresh / share.
 */
export function DirectoryControls({
  providers,
  serviceCount,
}: {
  providers: { slug: string; display_name: string; categories: string[] }[];
  /** How many services match the current filters. */
  serviceCount: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [term, setTerm] = useState(params.get("q") ?? "");
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const category = params.get("category") ?? "";
  const provider = params.get("provider") ?? "";
  const chosen = providers.find((p) => p.slug === provider);
  // Only providers with something to show in the chosen category.
  const offered = category ? providers.filter((p) => p.categories.includes(category)) : providers;
  const servicesText = `${serviceCount} ${serviceCount === 1 ? "service" : "services"}`;

  // Choosing a provider swaps the picker for its card (and back), taking the
  // pressed button with it: keep keyboard focus here rather than lose it.
  const providerArea = useRef<HTMLDivElement>(null);
  function chooseProvider(slug: string) {
    providerArea.current?.focus({ preventScroll: true });
    apply({ provider: slug });
  }

  function apply(next: Record<string, string>) {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  }

  useEffect(() => {
    // No-op when the term already matches the URL (initial mount, or a
    // value we just wrote) - avoids a redundant navigation.
    if (term.trim() === (params.get("q") ?? "")) return;
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      // If the user has since navigated into a code's detail page (or
      // anywhere off the list), don't yank them back with a stale search
      // write.
      if (window.location.pathname !== pathname) return;
      apply({ q: term.trim() });
    }, 250);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  return (
    <div className="mb-4 flex flex-col gap-3">
      <label className="block">
        <span className="sr-only">{t.searchLabel}</span>
        <input
          type="search"
          inputMode="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchLabel}
          // text-base on mobile keeps the computed size at 16px so iOS
          // Safari does not focus-zoom (globals.css enforces this app-wide
          // too; kept explicit here as this is the control in the bug
          // report); text-sm from md: up where zoom can't happen.
          className="w-full min-w-0 rounded-control border border-border-subtle bg-surface px-3 py-2.5 text-base text-text-primary outline-none focus:border-accent md:text-sm"
        />
      </label>
      <div ref={providerArea} tabIndex={-1} className="outline-none">
        <p role="status" className="sr-only">
          {chosen ? `${chosen.display_name}, ${servicesText}` : ""}
        </p>
        {chosen
          ? (
            <div className="flex items-center gap-3 rounded-card border border-border-subtle bg-surface p-3">
              <ProviderLogo logo={providerLogo(chosen.slug)} name={chosen.display_name} size={56} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-text-primary">{chosen.display_name}</p>
                <p className="text-sm text-text-muted">{servicesText}</p>
              </div>
              <button
                type="button"
                onClick={() => chooseProvider("")}
                className="min-h-11 shrink-0 rounded-control px-2 text-sm font-medium text-accent hover:underline"
              >
                {t.allProviders}
              </button>
            </div>
          )
          : <ProviderPicker providers={offered} onPick={chooseProvider} />}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-0 items-center gap-1.5 text-sm">
          <span className="shrink-0 text-text-muted">{t.categoryLabel}</span>
          <select
            value={category}
            onChange={(e) => apply({ category: e.target.value })}
            className="min-w-0 max-w-full rounded-control border border-border-subtle bg-surface px-2 py-1.5 text-base text-text-primary outline-none focus:border-accent md:text-sm"
          >
            <option value="">{t.allCategories}</option>
            {DIRECTORY_CATEGORIES.map((c: DirectoryCategory) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
