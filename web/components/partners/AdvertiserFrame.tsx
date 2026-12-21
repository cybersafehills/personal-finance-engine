import { CONTACT_EMAIL } from "../../shared/company";
import type { PortalOffer, PortalResult } from "../../lib/partners/portal";
import { OneLedgerLogo } from "../brand/OneLedgerLogo";

export function AdvertiserFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:py-14">
      <OneLedgerLogo />
      {children}
      <p className="mt-auto pt-6 text-xs text-text-muted">
        Questions? Write to <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-4">{CONTACT_EMAIL}</a>. This link is private to your
        company: anyone who has it can prepare ads for you.
      </p>
    </main>
  );
}

const PROBLEM: Record<Exclude<PortalResult["kind"], "ok">, [string, string]> = {
  unavailable: ["This link is no longer open.", "It may have expired or been withdrawn. Write to us and we'll send you a new one. Anything you already submitted is safe."],
  limited: ["Too many page loads.", "Wait a minute, then open the link again."],
  error: ["This page can't be loaded right now.", "Your ads are safe. Please try again shortly."],
};
export function PortalProblem({ kind }: { kind: keyof typeof PROBLEM }) {
  const [title, body] = PROBLEM[kind];
  return (
    <AdvertiserFrame>
      <div><h1 className="text-2xl font-semibold text-text-primary">{title}</h1><p className="mt-2 text-text-secondary">{body}</p></div>
    </AdvertiserFrame>
  );
}

const STATUS: Record<PortalOffer["status"], [string, string, string]> = {
  draft: ["Not submitted yet", "Finish it and submit it for review.", "bg-surface text-text-secondary border-border-strong"],
  in_review: ["In review", "We're checking it. We'll be in touch if anything needs to change.", "bg-attention-bg text-attention border-attention/30"],
  changes_requested: ["Changes needed", "Make the changes below, then submit it again.", "bg-attention-bg text-attention border-attention/30"],
  approved: ["Approved", "It can now appear in the places we agreed with you.", "bg-money-positive-bg text-money-positive border-money-positive/30"],
  paused: ["Paused", "It isn't being shown at the moment.", "bg-surface text-text-secondary border-border-strong"],
  ended: ["Ended", "It is no longer shown.", "bg-surface text-text-secondary border-border-strong"],
  rejected: ["Not accepted", "The reason is below. You can start a new ad.", "bg-surface text-text-secondary border-border-strong"],
};
export const statusCopy = (o: PortalOffer): [string, string, string] =>
  o.expired && (o.status === "approved" || o.status === "paused") ? ["Finished", "Its last day has passed, so it is no longer shown.", STATUS.ended[2]] : STATUS[o.status];
export function AdStatus({ offer }: { offer: PortalOffer }) {
  const [name, , tone] = statusCopy(offer);
  return <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${tone}`}>{name}</span>;
}
