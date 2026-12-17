import Constants from "expo-constants";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Platform, View } from "react-native";

import { Button, Card, Chip, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { createKeyTracker } from "@/features/pay/key";
import { createSupportRequest } from "@/features/support/api";
import {
  BODY_MAX,
  SUBJECT_MAX,
  SUPPORT_CATEGORIES,
  SUPPORT_WARNING,
  describeContext,
  draftFingerprint,
  draftProblem,
  type SupportCategory,
  type SupportContext,
} from "@/features/support/model";
import { space } from "@/theme/tokens";

// Opening a request. Nothing about the person, their money or their device is
// attached unless they tick the box, and the box shows exactly what is sent.

export default function NewSupportRequest() {
  const [category, setCategory] = useState<SupportCategory | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [attach, setAttach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same draft keeps the same key, so a retry after a dropped connection
  // can never open two requests. Editing the draft makes a new key.
  const keys = useRef(createKeyTracker());

  const context: SupportContext = {
    platform: Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web",
    app_version: String(Constants.expoConfig?.version ?? "unknown").slice(0, 40).replace(/[^A-Za-z0-9 ._/()-]/g, ""),
    screen: "Help & support",
  };

  async function submit() {
    if (busy) return;
    const draft = { category, subject, body };
    const problem = draftProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const token = keys.current.keyFor(draftFingerprint(draft, attach));
    const res = await createSupportRequest(draft, token, attach ? context : null);
    setBusy(false);
    if (res.ok) router.replace({ pathname: "/support/[id]", params: { id: res.value.id } });
    else setError(res.message);
  }

  return (
    <Screen>
      <ScreenHeader title="New request" subtitle="Tell us what you need help with." />
      <Card><Text variant="body">{SUPPORT_WARNING}</Text></Card>
      <Text variant="label" accessibilityRole="header">What is this about?</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
        {SUPPORT_CATEGORIES.map((c) => (
          <Chip key={c.value} label={c.label} selected={category === c.value} onPress={() => setCategory(c.value)} />
        ))}
      </View>
      <TextField label="Subject" value={subject} onChangeText={setSubject} maxLength={SUBJECT_MAX} autoCapitalize="sentences" />
      <TextField label="Message" value={body} onChangeText={setBody} maxLength={BODY_MAX} multiline />
      <Chip label={attach ? "App details will be shared" : "Share app details (optional)"} selected={attach} onPress={() => setAttach(!attach)} />
      {attach ? <Text variant="caption" color="textMuted">Attached: {describeContext(context)}. Nothing else about you or your device is sent.</Text> : null}
      {error ? <Text variant="label" color="attention" accessibilityRole="alert" accessibilityLiveRegion="assertive">{error}</Text> : null}
      <Button label={busy ? "Sending…" : "Send request"} disabled={busy} onPress={submit} />
    </Screen>
  );
}
