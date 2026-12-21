"use client";
import { useState } from "react";
import { PaymentQr } from "../../../components/pay/PaymentQr";
import { spacedCode } from "../../../shared/referrals";

/** The code, big enough to read out, and the ways to pass it on. */
export function ReferralShare({ url, code, text }: { url: string | null; code: string; text: string }) {
  const [message, setMessage] = useState("");
  async function copy(value: string, done: string) {
    try { await navigator.clipboard.writeText(value); setMessage(done); } catch { setMessage("Copying is not available here. Select the text and copy it."); }
  }
  async function share() {
    if (!navigator.share) return copy(text, "Invitation copied. Paste it into a message.");
    try { await navigator.share({ title: "Join me on OneLedger", text }); } catch { /* the person closed the share sheet */ }
  }
  return <div className="flex flex-col gap-3">
    <div className="rounded-control border border-dashed border-border-strong bg-background px-4 py-3 text-center">
      <p className="text-sm text-text-secondary">Your code</p>
      <p className={code.length === 8 ? "select-all font-mono text-2xl font-semibold tracking-widest text-text-primary" : "select-all break-all font-mono text-sm text-text-primary"}>{spacedCode(code)}</p>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <button type="button" onClick={share} className="min-h-11 rounded-control bg-accent px-4 font-medium text-accent-foreground">Share invitation</button>
      <button type="button" onClick={() => copy(url ?? code, url ? "Link copied." : "Code copied.")} className="min-h-11 rounded-control border border-border-strong px-4 font-medium text-text-primary">{url ? "Copy link" : "Copy code"}</button>
    </div>
    <p role="status" className="min-h-5 text-sm text-text-secondary">{message}</p>
    {url ? <details>
      <summary className="min-h-11 cursor-pointer content-center text-sm font-medium text-accent">Show a QR code</summary>
      <PaymentQr value={url} label="Scan to open your OneLedger invitation" />
    </details> : null}
  </div>;
}
