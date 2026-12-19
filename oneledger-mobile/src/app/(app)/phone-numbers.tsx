import { useCallback, useState } from "react";
import { Alert, View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { checkPhoneCode, makePhonePrimary, removePhone, sendPhoneCode, type PhoneResult } from "@/features/onboarding/phone-verification";
import { normalizeRwandaMsisdn, formatLocalMsisdn } from "@/features/pay/target";
import { fetchPhones } from "@/features/phone/api";
import { PHONE_WORDS } from "@/features/phone/words";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

const words = PHONE_WORDS.en.manage;
const setup = PHONE_WORDS.en.setup;
const MAX_NUMBERS = 3;

// The numbers you pay from: add one (proved by a texted code), choose the primary
// one, remove one. Same rules as the web page; the server enforces them.
export default function PhoneNumbers() {
  const load = useCallback(() => fetchPhones(), []);
  const { data, loading, refresh } = useQuery(load);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<{ id: string; number: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(action: () => Promise<PhoneResult>, done: (body: Record<string, unknown>) => void) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const res = await action();
      if (res.kind === "ok") done(res.body);
      else setProblem(res.kind === "unavailable" ? words.unavailable : res.message);
    } catch {
      setProblem(words.loadFailed);
    } finally {
      setBusy(false);
    }
  }

  function send() {
    const number = normalizeRwandaMsisdn(phone);
    if (!number) return setProblem(words.badNumber);
    void run(() => sendPhoneCode(number), (body) => {
      if (body.alreadyVerified === true) return setNotice(words.alreadyVerified);
      setCode("");
      setChallenge({ id: String(body.challengeId), number: formatLocalMsisdn(number) });
    });
  }

  const change = (action: () => Promise<PhoneResult>) => void run(action, () => refresh());

  function confirmRemove(id: string, number: string) {
    Alert.alert(words.removeTitle, words.removeBody(number), [
      { text: words.cancel, style: "cancel" },
      { text: words.remove, style: "destructive", onPress: () => change(() => removePhone(id)) },
    ]);
  }

  const phones = data?.kind === "ok" ? data.phones : [];
  const enabled = data?.kind === "ok" && data.enabled;

  return (
    <Screen>
      <ScreenHeader title={words.title} />
      <Text color="textSecondary">{words.intro}</Text>

      {loading && !data ? <Text color="textMuted">{words.loading}</Text> : null}
      {data?.kind === "error" ? <EmptyState title={words.loadFailed} action={<Button label={words.retry} onPress={refresh} />} /> : null}
      {data?.kind === "unavailable" ? <EmptyState title={words.unavailable} /> : null}

      {data?.kind === "ok" ? (
        <>
          {phones.length === 0 ? <Text color="textMuted">{words.none}</Text> : null}
          {phones.map((p) => (
            <Card key={p.id} style={{ gap: space[2] }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
                <Text variant="heading" tabular style={{ flex: 1 }}>{p.display}</Text>
                {p.isPrimary ? <Badge variant="neutral">{words.primary}</Badge> : null}
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
                {!p.isPrimary ? <Button label={words.makePrimary} variant="secondary" disabled={busy} onPress={() => change(() => makePhonePrimary(p.id))} /> : null}
                <Button label={words.remove} variant="ghost" disabled={busy} onPress={() => confirmRemove(p.id, p.display)} />
              </View>
            </Card>
          ))}
        </>
      ) : null}

      {notice ? <Text accessibilityRole="alert">{notice}</Text> : null}
      {problem ? <Text color="attention" accessibilityRole="alert">{problem}</Text> : null}

      {data?.kind !== "ok" ? null : !enabled ? (
        <Text color="textMuted">{words.unavailable}</Text>
      ) : challenge ? (
        <Card style={{ gap: space[3] }}>
          <Text>{setup.codeSub(challenge.number)}</Text>
          <TextField label={setup.codeLabel} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} />
          <Button
            label={setup.verify}
            fullWidth
            loading={busy}
            disabled={code.trim().length < 6}
            onPress={() => void run(() => checkPhoneCode(challenge.id, code), () => { setChallenge(null); setPhone(""); setNotice(words.added); refresh(); })}
          />
          <Button label={setup.changeNumber} variant="ghost" fullWidth disabled={busy} onPress={() => { setChallenge(null); setProblem(null); }} />
        </Card>
      ) : phones.length >= MAX_NUMBERS ? (
        <Text color="textMuted">{words.full}</Text>
      ) : (
        <Card style={{ gap: space[3] }}>
          <Text variant="heading">{words.add}</Text>
          <TextField label={setup.numberLabel} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={24} placeholder="078 812 3456" />
          <Button label={words.sendCode} fullWidth loading={busy} disabled={!phone.trim()} onPress={send} />
        </Card>
      )}
    </Screen>
  );
}
