"use client";
import { useEffect } from "react";
import { conversion, prepareConversions } from "../../lib/conversion-client";

export function ConversionMilestone({ event }: { event?: "onboarding_completed" }) {
  useEffect(() => {
    try {
      prepareConversions();
      if (!event) return;
      if (sessionStorage.getItem(`oneledger:${event}`)) return;
      if (conversion(event)) sessionStorage.setItem(`oneledger:${event}`, "1");
    } catch { /* Storage restrictions do not affect the journey. */ }
  }, [event]);
  return null;
}
