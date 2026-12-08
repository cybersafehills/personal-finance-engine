"use client";

import { usePathname } from "next/navigation";
import { Skeleton } from "../components/Skeleton";
import { AUTH_STAGE_ROUTES } from "../lib/auth-stage-routes";

export default function HomeLoading() {
  // A sign-in screen must not flash the shape of a dashboard while it arrives.
  if (AUTH_STAGE_ROUTES.has(usePathname())) {
    return <div role="status" aria-label="Loading" className="min-h-dvh" />;
  }
  return (
    <div className="flex flex-col gap-5" role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-32 rounded-card" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-20 rounded-card" />
        <Skeleton className="h-20 rounded-card" />
      </div>
      <div className="flex flex-col gap-2 rounded-card border border-border-subtle bg-surface p-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    </div>
  );
}
