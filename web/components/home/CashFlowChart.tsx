"use client";

import type { TrendBlock } from "../../lib/home/home-insights";
import { usePrivacy } from "../PrivacyProvider";

// Money in and money out per period, as paired bars. The same figures are in a
// table for screen readers.

export function CashFlowChart({ blocks }: { blocks: TrendBlock[] }) {
  const { isDashboardMasked: masked } = usePrivacy();

  if (blocks.length === 0) {
    return <p className="text-sm text-text-muted">No settled activity in this period yet.</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      {blocks.map((block) => {
        const show = (text: string) => (masked ? "••••••" : text);
        // Weekly and daily charts have more bars than a phone can label.
        const every = Math.ceil(block.points.length / 6);
        return (
          <div key={block.currency}>
            <dl className="grid gap-1 sm:grid-cols-3 sm:gap-3">
              {[
                ["Income", block.incomeText],
                ["Spent", block.spentText],
                ["Net", block.netText],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 sm:block">
                  <dt className="text-xs text-text-muted">{label}</dt>
                  <dd className="text-base font-semibold tabular-nums text-text-primary">
                    {show(value)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 text-xs text-text-muted">
              {masked
                ? "Amounts hidden"
                : block.retained === null
                ? "No money received in this period"
                : block.retained < 0
                ? "You spent more than you received in this period"
                : `You kept ${Math.round(block.retained)}% of what you received`}
              . Moves between your own accounts are not counted.
            </p>
            {!masked && (
              <>
                <div aria-hidden="true" className="mt-3 flex h-32 items-end gap-1 overflow-x-auto overflow-y-hidden">
                  {block.points.map((p, i) => (
                    <div key={p.key} className="flex h-full min-w-5 flex-1 flex-col justify-end gap-1">
                      <div
                        title={`${p.label}: in ${p.inText}, out ${p.outText}`}
                        className="flex flex-1 items-end justify-center gap-0.5"
                      >
                        <div className="w-2 rounded-t bg-chart-1 sm:w-3" style={{ height: `${p.inHeight}%` }} />
                        <div className="w-2 rounded-t bg-chart-2 sm:w-3" style={{ height: `${p.outHeight}%` }} />
                      </div>
                      <span className="h-4 whitespace-nowrap text-[10px] text-text-muted">
                        {i % every === 0 ? p.label : ""}
                      </span>
                    </div>
                  ))}
                </div>
                <p aria-hidden="true" className="mt-2 flex gap-4 text-xs text-text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-chart-1" /> Money in
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-chart-2" /> Money out
                  </span>
                </p>
                <table className="sr-only">
                  <caption>Money in and out, {block.currency}</caption>
                  <thead>
                    <tr><th scope="col">Period</th><th scope="col">Money in</th><th scope="col">Money out</th></tr>
                  </thead>
                  <tbody>
                    {block.points.map((p) => (
                      <tr key={p.key}><th scope="row">{p.label}</th><td>{p.inText}</td><td>{p.outText}</td></tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
