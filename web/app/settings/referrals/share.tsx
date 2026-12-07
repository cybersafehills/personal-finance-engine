"use client";
import { useState } from "react";
import { PaymentQr } from "../../../components/pay/PaymentQr";
export function ReferralShare({ url }: { url: string }) {
  const [message, setMessage] = useState("");
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: "Join me on OneLedger", url });
      else { await navigator.clipboard.writeText(url); setMessage("Invitation link copied."); }
    } catch { setMessage("Sharing was cancelled or unavailable. You can select and copy the link below."); }
  }
  return <div className="flex flex-col gap-3">
    <PaymentQr value={url} label="Scan to open your OneLedger invitation" />
    <input aria-label="Your invitation link" readOnly value={url} className="min-h-11 rounded-button border border-border-subtle p-2" onFocus={e => e.target.select()} />
    <button type="button" onClick={share} className="min-h-11 rounded-button bg-accent px-4 text-on-accent">Share invitation</button>
    <p role="status" className="text-sm">{message}</p>
  </div>;
}
