"use client";

import Link from "next/link";
import type { SpendingBlock } from "../../lib/home/home-insights";
import { usePrivacy } from "../PrivacyProvider";

// Where this month's money went: a donut of the biggest categories. In full
// privacy mode neither amounts nor shares are drawn (shapes leak proportions).

const COLOURS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

function ring(shares: number[]): string {
  let at = 0;
  const stops = shares.map((share, i) => {
    const start = at;
    at += share;
    return `${COLOURS[i % COLOURS.length]} ${start}% ${at}%`;
  });
  return `conic-gradient(${stops.join(", ")}, var(--border-subtle) ${at}% 100%)`;
}

export function SpendingBreakdown({ blocks }: { blocks: SpendingBlock[] }) {
  const { isDashboardMasked: masked } = usePrivacy();

  if (blocks.length === 0) {
    return (
      <p className="text-sm text-text-muted">
        Your spending categories appear after your first settled expense this month.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {blocks.map((block) => {
        const chart = !block.negative && !masked;
        return (
          <div key={block.currency} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {chart && (
              <div
                aria-hidden="true"
                className="relative mx-auto h-32 w-32 shrink-0 rounded-full"
                style={{ background: ring(block.rows.map((r) => r.share)) }}
              >
                <div className="absolute inset-4 rounded-full bg-surface" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm text-text-muted">
                Total spent{" "}
                <span className="font-semibold tabular-nums text-text-primary">
                  {masked ? "••••••" : block.totalText}
                </span>
              </p>
              {block.negative && (
                <p className="mt-1 text-sm text-text-muted">Net spending includes refunds.</p>
              )}
              <ul className="mt-2 grid gap-x-4 sm:grid-cols-2">
                {block.rows.map((row, i) => (
                  <li key={row.label}>
                    <Link
                      href={row.href}
                      className="flex min-h-11 items-center gap-2 rounded text-sm hover:underline"
                    >
                      {chart && (
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: COLOURS[i % COLOURS.length] }}
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate text-text-secondary">{row.label}</span>
                      <span className="tabular-nums text-text-primary">
                        {masked ? "••••••" : block.negative ? row.amountText : `${row.share.toFixed(1)}%`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
    </div>
  );
}
