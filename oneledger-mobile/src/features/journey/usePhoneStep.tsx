// The mobile number screen of setup: type it, prove it with a texted code, then say
// whether it is the phone used for transactions or add another. Where numbers
// aren't verified (server switch off, or a number outside Rwanda) it saves the
// contact number and moves on, as before.
import { useState } from "react";

import { dialCode, internationalPhone } from "@/features/onboarding/phone";
import { checkPhoneCode, makePhonePrimary, sendPhoneCode } from "@/features/onboarding/phone-verification";
import { saveContactPhone, type SaveResult } from "@/features/onboarding/service";

import { JourneyField, PaperLine, Paper } from "./Fields";
import type { JourneyFrameProps } from "./JourneyFrame";

type Screen = Pick<JourneyFrameProps, "title" | "subtitle" | "primary" | "secondary" | "children">;

type State =
  | { at: "number" }
  | { at: "code"; challengeId: string; number: string }
  | { at: "verified"; number: string; phoneId: string; isPrimary: boolean };

export function usePhoneStep(options: {
  country: string;
  copy: { title: string; sub: string; cta: string; skip?: string };
  busy: boolean;
  run: (work: () => Promise<SaveResult>, then: () => void) => Promise<void>;
  onSaved: (number: string) => void;
  onDone: () => void;
}): Screen {
  const { country, copy, busy, run, onSaved, onDone } = options;
  const [state, setState] = useState<State>({ at: "number" });
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  /** The primary number, once one is verified: a second one asks whether to replace it. */
  const [primary, setPrimary] = useState<string | null>(null);
  const skip = { label: copy.skip!, onPress: onDone };

  async function send(number: string): Promise<SaveResult> {
    const sent = await sendPhoneCode(number);
    if (sent.kind === "error") return { ok: false, message: sent.message };
    if (sent.kind === "unavailable" || sent.body.alreadyVerified === true) onDone();
    else {
      setCode("");
      setState({ at: "code", challengeId: String(sent.body.challengeId), number });
    }
    return { ok: true };
  }

  async function submitNumber(): Promise<SaveResult> {
    const number = internationalPhone(phone, country);
    if (!number) return { ok: false, message: `Check the number. It should look like ${dialCode(country)} 788 123 456.` };
    // Only the first number is the contact number.
    if (!primary) {
      const saved = await saveContactPhone(number);
      if (!saved.ok) return saved;
      onSaved(number);
    }
    if (!number.startsWith("+250")) {
      onDone();
      return { ok: true };
    }
    return send(number);
  }

  if (state.at === "code") {
    return {
      title: "Enter your code",
      subtitle: `We texted a 6-digit code to ${state.number}.`,
      primary: {
        label: "Verify",
        loading: busy,
        disabled: code.trim().length < 6,
        onPress: () => void run(async () => {
          const res = await checkPhoneCode(state.challengeId, code);
          if (res.kind === "error") return { ok: false, message: res.message };
          if (res.kind === "unavailable") onDone();
          else {
            const isPrimary = res.body.isPrimary === true;
            if (isPrimary) setPrimary(state.number);
            setState({ at: "verified", number: state.number, phoneId: String(res.body.phoneId), isPrimary });
          }
          return { ok: true };
        }, () => {}),
      },
      secondary: { label: "Change number", onPress: () => setState({ at: "number" }) },
      children: <JourneyField label="Code" value={code} onChangeText={setCode} editable={!busy} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} />,
    };
  }

  if (state.at === "verified") {
    const another = { label: "Add another number", onPress: () => { setPhone(""); setState({ at: "number" }); } };
    return state.isPrimary
      ? {
        title: "Is this the phone you'll use?",
        subtitle: "Number verified. OneLedger treats it as the phone you make transactions from.",
        primary: { label: "Yes, use this phone", loading: busy, onPress: onDone },
        secondary: another,
        children: <Paper><PaperLine name="Primary number" value={state.number} /></Paper>,
      }
      : {
        title: "Which phone will you use?",
        subtitle: "Both numbers are verified. Choose the one you make transactions from.",
        primary: {
          label: "Use the new number",
          loading: busy,
          onPress: () => void run(async () => {
            const res = await makePhonePrimary(state.phoneId);
            return res.kind === "error" ? { ok: false, message: res.message } : { ok: true };
          }, onDone),
        },
        secondary: { label: "Keep the first one", onPress: onDone },
        children: (
          <Paper>
            <PaperLine name="First number" value={primary ?? ""} />
            <PaperLine name="New number" value={state.number} />
          </Paper>
        ),
      };
  }

  return {
    title: copy.title,
    subtitle: copy.sub,
    primary: { label: copy.cta, loading: busy, disabled: !phone.trim(), onPress: () => void run(submitNumber, () => {}) },
    secondary: skip,
    children: <JourneyField label="Mobile number" value={phone} onChangeText={setPhone} editable={!busy} placeholder={`${dialCode(country)} 788 123 456`} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={24} help="Optional. The phone you make transactions from." />,
  };
}
