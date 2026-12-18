// Entering the emailed code: what both looks of the screen (plain and journey) share.
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useSession } from "@/features/auth/SessionProvider";
import { loadPendingSignupDetails, savePendingSignup } from "@/features/auth/pending-signup";
import { cleanCode, RESEND_COOLDOWN_SECONDS } from "@/features/auth/registration";
import { useLock } from "@/features/lock/LockProvider";
import { withTimeout } from "@/lib/with-timeout";

export function useVerifyEmail() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { verifySignupCode, resendSignupCode } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [saved, setSaved] = useState<string | null>(params.email ?? null);
  // Only asked when the app was reopened and the address isn't on the phone any more.
  const [typed, setTyped] = useState("");
  const email = saved ?? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed.trim()) ? typed.trim().toLowerCase() : null);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const inFlight = useRef(false);
  // A code was just sent, so the first resend waits out the server's one-minute limit.
  const [wait, setWait] = useState(params.email ? RESEND_COOLDOWN_SECONDS : 0);
  const [nextSendAt, setNextSendAt] = useState(() => params.email ? Date.now() + RESEND_COOLDOWN_SECONDS * 1000 : 0);
  const mounted = useRef(true);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    // Restoring this route must not restart the resend cooldown. The saved
    // timestamp is authoritative even when navigation already supplied the email.
    void loadPendingSignupDetails().then((found) => {
      if (mounted.current && found && (!params.email || found.email === params.email)) {
        setSaved(found.email);
        setNextSendAt(found.at + RESEND_COOLDOWN_SECONDS * 1000);
        setWait(Math.max(0, Math.ceil((found.at + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000)));
      }
    }).catch(() => undefined);
  }, [params.email]);
  useEffect(() => {
    if (!nextSendAt) return;
    const update = () => setWait(Math.min(RESEND_COOLDOWN_SECONDS, Math.max(0, Math.ceil((nextSendAt - Date.now()) / 1000))));
    const timer = setInterval(update, 1000);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") update(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [nextSendAt]);

  async function verify() {
    if (inFlight.current || !email) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const result = await withTimeout(() => verifySignupCode(email, code));
      // Before the mounted check: the new session usually closes this screen first, and
      // skipping this left a phone with app lock on locked right after signing up.
      if (result.ok) return releaseAfterSignIn();
      if (mounted.current) setProblem(result.message);
    } catch {
      if (mounted.current) setProblem("Couldn't verify this code. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function resend() {
    if (!email || Date.now() < nextSendAt || inFlight.current) return;
    inFlight.current = true;
    setResending(true);
    setNote(null);
    setProblem(null);
    try {
      const result = await withTimeout(() => resendSignupCode(email));
      if (!mounted.current) return;
      if (!result.ok) return setProblem(result.message);
      setNextSendAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
      setWait(RESEND_COOLDOWN_SECONDS);
      setNote("A new code is on its way.");
      await savePendingSignup(email);
    } catch {
      if (mounted.current) setProblem("Couldn't request a new code. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setResending(false);
    }
  }

  /** Keeps the digits of what was typed or pasted and returns them, so an unmanaged field can be corrected. */
  const enterCode = (t: string): string => { const clean = cleanCode(t); setCode(clean); setProblem(null); return clean; };
  return { saved, typed, setTyped, email, code, enterCode, problem, note, busy, resending, wait, verify, resend };
}
