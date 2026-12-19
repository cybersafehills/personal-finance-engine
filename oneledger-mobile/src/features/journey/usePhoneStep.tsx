// The mobile number screen of setup: type it, prove it with a texted code, then say
// whether it is the phone used for transactions or add another. Where numbers
// aren't verified (server switch off, or a number outside Rwanda) it saves the
// contact number and moves on, as before.
import { useState } from "react";

import { dialCode, internationalPhone } from "@/features/onboarding/phone";
import { checkPhoneCode, makePhonePrimary, sendPhoneCode } from "@/features/onboarding/phone-verification";
import { saveContactPhone, type SaveResult } from "@/features/onboarding/service";
import { PHONE_WORDS } from "@/features/phone/words";

import { JourneyField, PaperLine, Paper } from "./Fields";
import type { JourneyFrameProps } from "./JourneyFrame";

type Screen = Pick<JourneyFrameProps, "title" | "subtitle" | "primary" | "secondary" | "children">;

type State =
  | { at: "number" }
  | { at: "code"; challengeId: string; number: string }
  | { at: "verified"; number: string; phoneId: string; isPrimary: boolean };

const words = PHONE_WORDS.en.setup;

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
    if (!number) return { ok: false, message: words.checkNumber(`${dialCode(country)} 788 123 456`) };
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
      title: words.codeTitle,
      subtitle: words.codeSub(state.number),
      primary: {
        label: words.verify,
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
      secondary: { label: words.changeNumber, onPress: () => setState({ at: "number" }) },
      children: <JourneyField label={words.codeLabel} value={code} onChangeText={setCode} editable={!busy} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} />,
    };
  }

  if (state.at === "verified") {
    const another = { label: words.addAnother, onPress: () => { setPhone(""); setState({ at: "number" }); } };
    return state.isPrimary
      ? {
        title: words.primaryTitle,
        subtitle: words.primarySub,
        primary: { label: words.useThisPhone, loading: busy, onPress: onDone },
        secondary: another,
        children: <Paper><PaperLine name={words.primaryName} value={state.number} /></Paper>,
      }
      : {
        title: words.chooseTitle,
        subtitle: words.chooseSub,
        primary: {
          label: words.useNew,
          loading: busy,
          onPress: () => void run(async () => {
            const res = await makePhonePrimary(state.phoneId);
            return res.kind === "error" ? { ok: false, message: res.message } : { ok: true };
          }, onDone),
        },
        secondary: { label: words.keepFirst, onPress: onDone },
        children: (
          <Paper>
            <PaperLine name={words.firstName} value={primary ?? ""} />
            <PaperLine name={words.newName} value={state.number} />
          </Paper>
        ),
      };
  }

  return {
    title: copy.title,
    subtitle: copy.sub,
    primary: { label: copy.cta, loading: busy, disabled: !phone.trim(), onPress: () => void run(submitNumber, () => {}) },
    secondary: skip,
    children: <JourneyField label={words.numberLabel} value={phone} onChangeText={setPhone} editable={!busy} placeholder={`${dialCode(country)} 788 123 456`} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={24} help={words.numberHelp} />,
  };
}
