"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { HomeMonthlyReport } from "../../lib/home/monthly-report-data";
import { PieIcon } from "../icons";

const subscribe = () => () => {};

function wasOpened(report: HomeMonthlyReport): boolean {
  try {
    return window.localStorage.getItem(report.seenKey) === report.id;
  } catch {
    return false;
  }
}

/** Shown until this report is opened from here; remembered in this browser only. */
export function ReportBanner({ report }: { report: HomeMonthlyReport }) {
  // Hidden on the server, so an already-opened report never flashes up.
  const opened = useSyncExternalStore(subscribe, () => wasOpened(report), () => true);
  if (opened) return null;

  return (
    <Link
      href={`/reports/statements/${report.id}`}
      onClick={() => {
        try {
          window.localStorage.setItem(report.seenKey, report.id);
        } catch {
          // Private browsing: the banner simply shows again next time.
        }
      }}
      className="flex min-h-[4.5rem] items-center gap-3.5 rounded-card border border-border-subtle bg-surface px-4 py-3 shadow-sm hover:bg-background"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <PieIcon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1 text-sm font-semibold text-text-primary">
        See your monthly report for {report.periodLabel}
      </span>
      <span aria-hidden="true" className="text-lg text-text-muted">›</span>
    </Link>
  );
}
