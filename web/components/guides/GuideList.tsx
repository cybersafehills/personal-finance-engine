"use client";

import Link from "next/link";
import { useState } from "react";
import {
  GUIDE_GROUPS,
  type Guide,
  type GuideGroup,
  searchGuides,
} from "../../lib/guides/definitions";

export function GuideList({ guides }: { guides: Guide[] }) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<GuideGroup[]>(["Start here"]);
  const searching = query.trim() !== "";
  const found = searchGuides(guides, query);

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Find a guide"
        placeholder="Search a task or feature"
        autoComplete="off"
        className="min-h-11 w-full rounded-control border border-border-subtle bg-surface px-3 text-base text-text-primary placeholder:text-text-muted"
      />

      {GUIDE_GROUPS.map((group) => {
        const items = found.filter((g) => g.group === group);
        if (items.length === 0) return null;
        const open = searching || expanded.includes(group);
        return (
          <section key={group} className="flex flex-col gap-2">
            <h2>
              <button
                type="button"
                aria-expanded={open}
                onClick={() =>
                  setExpanded((prev) =>
                    prev.includes(group)
                      ? prev.filter((g) => g !== group)
                      : [...prev, group]
                  )}
                className="flex min-h-11 w-full items-center justify-between text-left text-sm font-semibold text-text-primary"
              >
                {group}
                <span aria-hidden="true" className="text-text-muted">{open ? "−" : "+"}</span>
              </button>
            </h2>
            {open && (
              <ul className="flex flex-col gap-2">
                {items.map((guide) => (
                  <li key={guide.id}>
                    <Link
                      href={`/guides/${guide.id}`}
                      className="flex flex-col gap-0.5 rounded-card border border-border-subtle bg-surface p-4 transition-colors hover:bg-background focus-visible:bg-background"
                    >
                      <span className="text-sm font-medium text-text-primary">{guide.title}</span>
                      <span className="text-sm text-text-muted">
                        {guide.steps.length} {guide.steps.length === 1 ? "step" : "steps"} · {guide.description}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {found.length === 0 && (
        <p role="status" className="py-6 text-center text-sm text-text-muted">
          No guides match. Try “transaction” or “budget”.
        </p>
      )}
    </div>
  );
}
