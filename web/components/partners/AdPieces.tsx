"use client";
/* eslint-disable @next/next/no-img-element -- banners come from a public storage bucket at their own sizes */

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { CREATIVE_SLOTS, LOGO_SPEC, checkImage, suggestTextMode, type CreativeSlot } from "../../../platform/lib/console/creatives";
import { removeBanner, saveAd, saveBanner, saveBrandLook, submitAd, type Result } from "../../app/advertiser/[token]/actions";
import type { Portal, PortalOffer } from "../../lib/partners/portal";

const input = "min-h-11 w-full rounded-control border border-border-strong bg-background px-3 py-2 text-base text-text-primary sm:text-sm";
const label = "flex min-w-0 flex-col gap-1 text-sm font-medium text-text-primary";
const hint = "text-xs font-normal text-text-muted";
export const primaryButton = "inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-5 text-sm font-medium text-accent-foreground disabled:opacity-50";
// Where each size is seen, in the advertiser's words (creatives.ts speaks to staff).
const WHERE: Record<CreativeSlot, string> = {
  wide: "Home and other wide places", square: "Paying a person or a merchant", bar: "Plan and Transactions",
  tall: "Places that show a tall card", hero: "The top of your offer when someone opens it",
};
const quietButton = "inline-flex min-h-11 items-center justify-center rounded-control border border-border-strong bg-surface px-4 text-sm font-medium text-text-primary disabled:opacity-50";
const imageUrl = (path: string) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/partner-creatives/${path}`;

function Outcome({ result }: { result: Result | null }) {
  if (!result) return null;
  return (
    <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-money-positive" : "text-attention"}`}>{result.message}</p>
  );
}

function useAction() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result | null>(null);
  const run = (work: () => Promise<Result>, after?: (r: Result) => void) => {
    setResult(null);
    start(async () => {
      let r: Result;
      try { r = await work(); } catch { r = { ok: false, message: "That didn't go through. Check your connection and try again." }; }
      setResult(r);
      after?.(r);
    });
  };
  return { pending, result, setResult, run };
}

/** The ad's words. Saving a new ad moves on to its brand look and banners. */
export function AdDetailsForm({ token, offer, financial, today }: { token: string; offer: PortalOffer | null; financial: boolean; today: string }) {
  const router = useRouter();
  const { pending, result, run } = useAction();
  return (
    <form
      id="ad-details"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => saveAd(token, offer?.id ?? null, form), (r) => {
          if (r.ok && !offer && r.offerId) router.push(`/advertiser/${token}/${r.offerId}`);
        });
      }}
    >
      <label className={`${label} sm:col-span-2`}>Headline
        <span className={hint}>The first thing people read. Up to 80 characters.</span>
        <input name="title" required minLength={3} maxLength={80} defaultValue={offer?.title} className={input} /></label>
      <label className={`${label} sm:col-span-2`}>Benefit
        <span className={hint}>One line on what people get. Up to 160 characters.</span>
        <input name="benefit" required minLength={3} maxLength={160} defaultValue={offer?.benefit} className={input} /></label>
      <label className={label}>Category
        {financial ? <><input type="hidden" name="category" value="Banking" /><input value="Banking" disabled className={input} /></> : (
          <select name="category" defaultValue={offer?.category ?? "Connectivity"} className={input}><option>Connectivity</option><option>Learning</option></select>)}</label>
      <label className={label}>Last day to show it
        <input name="ends_on" type="date" required min={today} defaultValue={offer?.ends_on} className={input} /></label>
      <label className={`${label} sm:col-span-2`}>Who can take it up
        <span className={hint}>For example: adults in Rwanda, new customers only.</span>
        <input name="eligibility" required minLength={3} maxLength={300} defaultValue={offer?.eligibility} className={input} /></label>
      <label className={`${label} sm:col-span-2`}>Where a tap leads
        <span className={hint}>A secure web address starting with https://</span>
        <input name="destination" type="url" inputMode="url" required pattern="https://.*" title="Start with https://" maxLength={500} placeholder="https://" defaultValue={offer?.destination_url} className={input} /></label>
      <label className={`${label} sm:col-span-2`}>Terms shown to people
        <span className={hint}>The conditions that matter, in plain words. 10 to 1,000 characters.</span>
        <textarea name="terms" required minLength={10} maxLength={1000} rows={4} defaultValue={offer?.terms} className={input} /></label>
      {financial ? (
        <label className={`${label} sm:col-span-2`}>Financial disclosure
          <span className={hint}>Say that this is a paid placement, not a OneLedger recommendation or guarantee, and that no return is promised.</span>
          <textarea name="disclosure" required minLength={40} maxLength={600} rows={3} defaultValue={offer?.financial_disclosure ?? ""} className={input} /></label>
      ) : null}
      <label className="flex min-h-11 items-center gap-3 text-sm text-text-primary sm:col-span-2">
        <input name="home_featured" type="checkbox" defaultChecked={offer?.home_featured} className="size-5 accent-[var(--accent)]" /> I&apos;d like this considered for the Home screen
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={offer ? quietButton : primaryButton}>{pending ? "Saving…" : offer ? "Save details" : "Save and add your images"}</button>
        <Outcome result={result} />
      </div>
    </form>
  );
}

function ColourField({ name, title, value, onChange }: { name: string; title: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className={label}>
      <label htmlFor={name}>{title}</label>
      <span className="flex gap-2">
        <input type="color" aria-label={`${title}, colour picker`} value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#384717"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-11 w-14 shrink-0 cursor-pointer rounded-control border border-border-strong bg-background p-1" />
        <input id={name} name={name} value={value} onChange={(e) => onChange(e.target.value)} placeholder="#123456" pattern="#[0-9A-Fa-f]{6}" title="A colour like #1A2B3C" maxLength={7} className={`${input} font-mono`} />
      </span>
    </div>
  );
}

export function BrandLookForm({ token, portal }: { token: string; portal: Portal }) {
  const { pending, result, setResult, run } = useAction();
  const [colour, setColour] = useState(portal.brand_colour ?? "");
  const [alt, setAlt] = useState(portal.brand_colour_alt ?? "");
  const [text, setText] = useState(portal.brand_text);
  const logo = useRef<HTMLInputElement>(null);
  if (portal.brand_locked) {
    return <p className="text-sm text-text-secondary">Your brand look is locked while an ad is in review or live, so it can&apos;t change under an approved ad. Write to us if something needs correcting.</p>;
  }
  return (
    <form
      id="ad-brand"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => saveBrandLook(token, form), (r) => { if (r.ok && logo.current) logo.current.value = ""; });
      }}
    >
      <ColourField name="brand_colour" title="Main brand colour" value={colour} onChange={(v) => { setColour(v); if (/^#[0-9a-fA-F]{6}$/.test(v)) setText(suggestTextMode(v)); }} />
      <ColourField name="brand_colour_alt" title="Second colour (optional)" value={alt} onChange={setAlt} />
      <label className={label}>Text on your colour
        <select name="brand_text" value={text} onChange={(e) => setText(e.target.value as "light" | "dark")} className={input}><option value="light">White text</option><option value="dark">Dark text</option></select></label>
      <label className={label}>Website (optional)
        <input name="website" type="url" pattern="https://.*" title="Start with https://" maxLength={500} placeholder="https://" defaultValue={portal.website_url ?? ""} className={input} /></label>
      <label className={`${label} sm:col-span-2`}>App link (optional)
        <input name="app_url" type="url" pattern="https://.*" title="Start with https://" maxLength={500} placeholder="https://" defaultValue={portal.app_url ?? ""} className={input} /></label>
      <div className="flex items-center gap-4 sm:col-span-2">
        {portal.logo_path
          ? <img src={imageUrl(portal.logo_path)} alt={`${portal.advertiser} logo`} className="size-16 shrink-0 rounded-control border border-border-subtle object-contain" />
          : <span className="grid size-16 shrink-0 place-items-center rounded-control border border-dashed border-border-strong text-xs text-text-muted">No logo</span>}
        <label className={`${label} min-w-0`}>Logo
          <span className={hint}>{LOGO_SPEC.note}</span>
          <input ref={logo} name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="max-w-full text-sm font-normal"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const check = checkImage(new Uint8Array(await file.arrayBuffer()), "logo");
              if (!check.ok) { event.target.value = ""; setResult({ ok: false, message: check.message }); } else setResult(null);
            }} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={quietButton}>{pending ? "Saving…" : "Save brand look"}</button>
        <Outcome result={result} />
      </div>
    </form>
  );
}

/** What the app draws for a size without a banner: the brand's colours, logo and headline. */
function BuiltBanner({ portal, offer, slot }: { portal: Portal; offer: PortalOffer; slot: CreativeSlot }) {
  const from = portal.brand_colour ?? "#475569";
  const bar = slot === "bar";
  return (
    <div className={`flex h-full w-full ${bar ? "items-center gap-2 px-3" : "flex-col justify-between p-4"}`}
      style={{ background: `linear-gradient(135deg, ${from}, ${portal.brand_colour_alt ?? from})`, color: portal.brand_text === "dark" ? "#111827" : "#ffffff" }}>
      <span className="flex min-w-0 items-center gap-2 text-xs">
        {portal.logo_path ? <img src={imageUrl(portal.logo_path)} alt="" className={`${bar ? "size-5" : "size-8"} shrink-0 rounded object-contain`} /> : null}
        <span className={bar ? "sr-only" : "truncate"}>Sponsored · {portal.advertiser}</span>
      </span>
      <span className={`font-semibold leading-tight ${bar ? "truncate text-sm" : "text-lg"}`}>{offer.title}</span>
    </div>
  );
}

export function BannerSlot({ token, portal, offer, slot, editable }: { token: string; portal: Portal; offer: PortalOffer; slot: CreativeSlot; editable: boolean }) {
  const spec = CREATIVE_SLOTS[slot];
  const asset = offer.assets[slot];
  const file = useRef<HTMLInputElement>(null);
  const { pending, result, setResult, run } = useAction();
  return (
    <li className="flex flex-col gap-3 rounded-card border border-border-subtle bg-background p-4">
      <div>
        <h3 className="text-sm font-semibold text-text-primary">{spec.label} <span className="font-normal text-text-muted">{spec.width} × {spec.height}</span></h3>
        <p className="mt-0.5 text-xs text-text-muted">{WHERE[slot]}. {spec.note}</p>
      </div>
      <div className="overflow-hidden rounded-control border border-border-subtle bg-surface" style={{ aspectRatio: `${spec.width} / ${spec.height}`, maxWidth: slot === "tall" ? "12rem" : slot === "square" ? "14rem" : undefined }}>
        {asset
          ? <img src={imageUrl(asset.path)} alt={`Your ${spec.label.toLowerCase()}`} className="h-full w-full object-cover" />
          : slot === "hero"
          ? <div className="grid h-full place-items-center p-4 text-center text-xs text-text-muted">Without an image, your brand colour is used here.</div>
          : <BuiltBanner portal={portal} offer={offer} slot={slot} />}
      </div>
      {editable ? (
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-label={`${spec.label} image file`}
            onChange={async (event) => {
              const chosen = event.target.files?.[0];
              event.target.value = "";
              if (!chosen) return;
              const check = checkImage(new Uint8Array(await chosen.arrayBuffer()), slot);
              if (!check.ok) { setResult({ ok: false, message: check.message }); return; }
              const form = new FormData();
              form.set("file", chosen);
              run(() => saveBanner(token, offer.id, slot, form));
            }} />
          <button type="button" disabled={pending} onClick={() => file.current?.click()} className={quietButton}
            aria-label={`${asset ? "Replace" : "Upload"} the ${spec.label.toLowerCase()}`}>{pending ? "Working…" : asset ? "Replace" : "Upload"}</button>
          {asset ? <button type="button" disabled={pending} onClick={() => run(() => removeBanner(token, offer.id, slot))} aria-label={`Remove the ${spec.label.toLowerCase()}`} className="min-h-11 px-2 text-sm text-text-secondary underline underline-offset-4">Remove</button> : null}
        </div>
      ) : null}
      <Outcome result={result} />
    </li>
  );
}

export function SubmitAd({ token, offerId, again }: { token: string; offerId: string; again: boolean }) {
  const { pending, result, run } = useAction();
  const [agreed, setAgreed] = useState(false);
  // Send what is on the screen: anything typed but not saved is saved first.
  const submit = () => {
    const details = document.getElementById("ad-details") as HTMLFormElement | null;
    const brand = document.getElementById("ad-brand") as HTMLFormElement | null;
    if (details && !details.reportValidity()) return;
    if (brand && !brand.reportValidity()) return;
    run(async () => {
      if (details) { const r = await saveAd(token, offerId, new FormData(details)); if (!r.ok) return r; }
      if (brand) { const r = await saveBrandLook(token, new FormData(brand)); if (!r.ok) return r; }
      return submitAd(token, offerId);
    });
  };
  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-start gap-3 text-sm text-text-primary">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
        We have the right to use these words, logos and images, and what the ad says is true.
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!agreed || pending} onClick={submit} className={primaryButton}>{pending ? "Submitting…" : again ? "Submit again" : "Submit for review"}</button>
        <Outcome result={result} />
      </div>
    </div>
  );
}
