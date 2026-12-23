import Feather from "@expo/vector-icons/Feather";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, Share, View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SkeletonRows, Text, TextField } from "@/components/ds";
import { fillUssdTemplate, type ParamSpec } from "@/features/ussd/capability";
import { openDialer } from "@/features/ussd/dial";
import { getFavouriteIds, getServiceCodeBySlug, reportServiceCode, REPORT_TYPES, toggleFavourite, type ReportType } from "@/features/ussd/queries";
import { firstSentence, friendlyTemplate, spokenTemplate } from "@/features/ussd/text";
import { categoryLabel } from "@/features/ussd/types";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { serviceLogo } from "../../../../../web/shared/institutions";

// One service code, built around using it: what it is, the code (filled in when it
// needs your details) and a button that opens your dialer with it. Everything else
// (how it works, the source, reporting a mistake) sits below, in "About this code".
// It never dials by itself: only your tap opens the dialer, and you approve the
// request with your provider on your own phone.
export default function UssdCode() {
  const m = useMessages();
  const words = m.connect.ussd;
  const { colors } = useTheme();
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const load = useCallback(async () => {
    if (!slug) return null;
    // Without a connection there are no favourites to read, but the saved code still works.
    const [code, favouriteIds] = await Promise.all([getServiceCodeBySlug(slug), getFavouriteIds().catch(() => null)]);
    return code ? { code, favourite: favouriteIds?.has(code.id) ?? false, savedAt: code.cachedAt ?? null } : null;
  }, [slug]);
  const { data, loading, error, refresh } = useQuery(load);

  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const specs: ParamSpec[] = useMemo(
    () =>
      (data?.code.parameters ?? []).map((p) => ({
        key: p.key,
        kind: p.kind,
        required: p.required,
        formatRegex: p.formatRegex,
        minLength: p.minLength,
        maxLength: p.maxLength,
      })),
    [data],
  );

  // The native header just says what this is; the code's own name is the heading below.
  const header = <ScreenHeader title={words.codeTitle} />;

  if (!data) {
    return (
      <Screen>
        {header}
        {loading ? (
          <SkeletonRows count={3} rowHeight={72} label={words.loadingCode} />
        ) : (
          <EmptyState
            title={error ? words.loadFailed : words.notFound}
            action={error ? <Button label={m.common.tryAgain} variant="secondary" onPress={refresh} /> : undefined}
          />
        )}
      </Screen>
    );
  }

  const { code, favourite, savedAt } = data;
  const needsDetails = code.acceptsParameters && code.parameters.length > 0;
  const filled = code.acceptsParameters
    ? fillUssdTemplate(code.template, values, specs)
    : ({ ok: true, display: code.template, dial: code.template } as const);
  const dialString = filled.ok ? filled.dial : null;
  const touched = Object.values(values).some((v) => v.trim() !== "");
  const deprecated = code.state === "deprecated";
  const unavailable = code.state === "temporarily_unavailable";
  const blocked = unavailable;
  const summary = firstSentence(code.description);

  async function onDial() {
    if (!dialString) return;
    setNote(null);
    if (!(await openDialer(dialString, code.id))) {
      setNote(words.dialerFailed);
    }
  }

  async function onShare() {
    if (!dialString) return;
    setNote(null);
    try {
      await Share.share({ message: dialString });
    } catch {
      setNote(words.shareFailed);
    }
  }

  async function onStar() {
    try {
      await toggleFavourite(code.id, favourite);
    } catch {
      setNote(words.favouriteFailed);
    }
    refresh();
  }

  return (
    <Screen>
      {header}

      <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
        <ProviderLogo logo={serviceLogo(code.providerSlug, code.category)} name={code.provider || code.name} size={56} />
        <View style={{ flex: 1, minWidth: 0, gap: space[1] }}>
          <Text variant="title" accessibilityRole="header" numberOfLines={3}>
            {code.name}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] }}>
            {code.provider ? <Text variant="label" color="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>{code.provider}</Text> : null}
            {categoryLabel(code.category) ? <Badge>{categoryLabel(code.category) ?? ""}</Badge> : null}
          </View>
        </View>
        {savedAt === null ? <Pressable
          accessibilityRole="button"
          accessibilityLabel={favourite ? words.removeFavourite : words.addFavourite}
          accessibilityState={{ selected: favourite }}
          onPress={onStar}
          style={{ width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: "center", justifyContent: "center" }}
        >
          <Feather name="star" size={24} color={favourite ? colors.accent : colors.textMuted} />
        </Pressable> : null}
      </View>

      {savedAt !== null ? <Notice>{words.offlineCode(formatDateTime(new Date(savedAt).toISOString()))}</Notice> : null}
      {summary ? <Text color="textSecondary">{summary}</Text> : null}

      {deprecated ? (
        <Notice tone="attention">
          {words.deprecated}
          {code.replacementSlug ? words.useCurrentHint : ""}
        </Notice>
      ) : null}
      {deprecated && code.replacementSlug ? (
        <Button
          label={words.useCurrent}
          variant="secondary"
          onPress={() => router.replace({ pathname: "/ussd/[slug]", params: { slug: code.replacementSlug! } })}
        />
      ) : null}
      {unavailable ? <Notice tone="attention">{words.unavailable}</Notice> : null}
      {code.riskText ? <Notice tone="attention">{code.riskText}</Notice> : null}

      {needsDetails ? (
        <View style={{ gap: space[2] }}>
          <Text variant="bodyStrong" accessibilityRole="header">
            {words.yourDetails}
          </Text>
          {code.parameters.map((p) => (
            <TextField
              key={p.key}
              label={p.required ? p.label : words.optional(p.label)}
              help={p.formatHint ?? undefined}
              value={values[p.key] ?? ""}
              onChangeText={(text) => setValues((v) => ({ ...v, [p.key]: text }))}
              keyboardType={p.kind === "amount" || p.kind === "phone" ? "number-pad" : "default"}
              autoCapitalize="none"
              autoCorrect={false}
            />
          ))}
        </View>
      ) : null}

      <Card style={{ gap: space[3] }}>
        <Text variant="caption" color="textMuted">
          {dialString ? words.yourCode : words.theCode}
        </Text>
        <Text
          variant="display"
          tabular
          selectable
          color={dialString ? "textPrimary" : "textMuted"}
          accessibilityLabel={dialString ? words.codeToDial(dialString) : words.codeTemplate(spokenTemplate(code.template))}
          style={{ fontSize: 22, lineHeight: 28 }}
        >
          {dialString ?? friendlyTemplate(code.template)}
        </Text>
        {!dialString ? (
          <Text variant="label" color={touched && !filled.ok ? "attention" : "textMuted"} accessibilityLiveRegion="polite">
            {touched && !filled.ok ? filled.error : words.fillIn}
          </Text>
        ) : null}

        <Text variant="caption" color="textSecondary">
          {needsDetails ? words.fillThenDial : words.dialerNote}
        </Text>
        <Button
          label={words.dial}
          fullWidth
          disabled={!dialString || blocked}
          onPress={onDial}
        />
        <Button label={words.shareCode} variant="secondary" fullWidth disabled={!dialString} onPress={onShare} />
        {note ? (
          <Text variant="caption" color="textSecondary" accessibilityRole="alert">
            {note}
          </Text>
        ) : null}
      </Card>

      <View style={{ borderWidth: 1, borderColor: colors.borderSubtle, borderRadius: radii.control, overflow: "hidden", backgroundColor: colors.surface }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.about}
          accessibilityState={{ expanded: aboutOpen }}
          onPress={() => setAboutOpen((open) => !open)}
          style={({ pressed }) => [
            { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space[3] },
            pressed && { backgroundColor: colors.background },
          ]}
        >
          <Text variant="bodyStrong">{words.about}</Text>
          <Feather name={aboutOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textMuted} />
        </Pressable>
        {aboutOpen ? (
          <View style={{ gap: space[3], padding: space[3], borderTopWidth: 1, borderTopColor: colors.borderSubtle }}>
            {code.description ? <Text color="textSecondary">{code.description}</Text> : null}
            {code.cautionText ? <Notice>{code.cautionText}</Notice> : null}
            {code.steps.length > 0 ? (
              <View style={{ gap: space[1] }}>
                <Text variant="bodyStrong">{words.howToUse}</Text>
                {code.steps.map((step, i) => (
                  <Text key={i} color="textSecondary">{`${i + 1}. ${step}`}</Text>
                ))}
              </View>
            ) : null}
            <View style={{ gap: space[1] }}>
              <Text variant="bodyStrong">{words.source}</Text>
              <Text variant="label" color="textMuted">
                {code.sourceLabel ?? words.notRecorded}
              </Text>
              {code.sourceUrl ? (
                <Button label={words.openSource} size="sm" variant="ghost" onPress={() => Linking.openURL(code.sourceUrl!)} />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      {savedAt === null ? <ReportForm serviceCodeId={code.id} /> : null}
    </Screen>
  );
}

function Notice({ children, tone }: { children: React.ReactNode; tone?: "attention" }) {
  return (
    <Card>
      <Text variant="label" color={tone === "attention" ? "attention" : "textSecondary"}>
        {children}
      </Text>
    </Card>
  );
}

function ReportForm({ serviceCodeId }: { serviceCodeId: string }) {
  const m = useMessages();
  const words = m.connect.ussd;
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ReportType>("incorrect_code");
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  if (status === "done") {
    return (
      <Text color="moneyPositive" accessibilityRole="alert">
        {words.thanks}
      </Text>
    );
  }
  if (!open) return <Button label={words.reportLink} variant="ghost" onPress={() => setOpen(true)} />;

  async function send() {
    setStatus("sending");
    setError(null);
    const failure = await reportServiceCode(serviceCodeId, type, details);
    if (failure) {
      setError(failure);
      setStatus("idle");
    } else setStatus("done");
  }

  return (
    <Card style={{ gap: space[2] }}>
      <Text variant="bodyStrong">{words.reportTitle}</Text>
      <View style={{ gap: space[1] }}>
        {REPORT_TYPES.map((key) => (
          <Button key={key} label={words.reportTypes[key]} variant={type === key ? "primary" : "secondary"} onPress={() => setType(key)} />
        ))}
      </View>
      <TextField label={words.reportDetails} value={details} onChangeText={setDetails} multiline maxLength={2000} />
      {error ? (
        <Text variant="caption" color="attention" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button label={words.sendReport} fullWidth loading={status === "sending"} onPress={send} />
      <Button label={m.common.cancel} variant="ghost" onPress={() => setOpen(false)} />
    </Card>
  );
}
