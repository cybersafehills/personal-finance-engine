import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";

import { fetchSaveOnPrefs, saveSaveOnPrefs } from "@/api/mobile-api";
import { FoldFigure } from "@/components/brand/FoldFigure";
import type { FoldPose } from "@/components/brand/fold";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { useAppContent } from "@/features/app-content/content";
import { FeeCompare } from "@/features/save-on/FeeCompare";
import { rwf } from "@/features/save-on/format";
import { hasSavingsActivity } from "@/features/save-on/savings";
import { SaveOnOverview, useSaveOnSavings } from "@/features/save-on/SaveOnSavingsCard";
import type { SaveOnLevels, SaveOnPrefs, SaveOnThreshold } from "@/features/save-on/types";
import { useQuery } from "@/hooks/useQuery";
import { getMessages, useMessages } from "@/i18n/messages";
import { bearerText } from "@/features/bills/server-words";
import { formatRwf } from "@/lib/money";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

// The example's figures; its words are in the catalog.
const EXAMPLE = { singleFeeMinor: "1500", partsFeeMinor: "500", keepMinor: "1000", parts: 2 };
const ORDER: SaveOnThreshold[] = ["any", "balanced", "bigger"];

/** The name of a level, and the line under it (its figure is the server's, never typed here). */
function describe(value: SaveOnThreshold, levels: SaveOnLevels): { name: string; tag: string | null; hint: string } {
  const S = getMessages().planning.saveOn.settings;
  const l = S.levels[value];
  const tag = "tag" in l ? l.tag : null;
  if ("hint" in l) return { name: l.name, tag, hint: l.hint };
  const min = levels[value];
  return { name: l.name, tag, hint: min ? S.atLeast(rwf(min), value === "bigger") : S.noFigure };
}

// Save On, in the order a person needs it: where you stand (not on yet, ready, or what
// you've saved), the one choice you have, then how it works and where. Over-the-eKash-limit
// amounts do not depend on that choice.
export default function SaveOn() {
  const m = useMessages();
  const { settings } = useAppContent();
  const S = m.planning.saveOn.settings;
  const styles = useStyles();
  const { colors } = useTheme();
  const { payOn, assistedOn } = useNavigationChrome();
  const load = useCallback(() => fetchSaveOnPrefs(), []);
  const { data, loading, refresh } = useQuery(load);
  const savings = useSaveOnSavings();
  const [local, setLocal] = useState<SaveOnPrefs | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const prefs = local ?? (data?.ok ? data.preferences : null);
  const levels: SaveOnLevels = data?.ok ? data.levels : {};
  const active = !!savings && hasSavingsActivity(savings);
  const on = prefs?.feeSavingEnabled === true;
  // Feature state still selects the hero; educational sections open only on request.
  const newHere = !!prefs && !on && !active;

  async function save(next: SaveOnPrefs) {
    const before = prefs;
    setLocal(next);
    setStatus(null);
    setBusy(true);
    const res = await saveSaveOnPrefs(next).catch(() => ({ ok: false as const, message: S.saveFailed }));
    setBusy(false);
    if (res.ok) {
      setLocal(res.preferences);
      setStatus(S.saved);
    } else {
      setLocal(before);
      setStatus(bearerText(res.message, "saveOn"));
    }
  }

  const note = status ? (
    <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite">
      {status}
    </Text>
  ) : null;

  return (
    <Screen>
      <ScreenHeader title={S.title} subtitle={S.subtitle} />

      {savings && active ? <SaveOnOverview savings={savings} /> : null}

      {!prefs ? (
        loading ? (
          <Text variant="label" color="textMuted">
            {m.common.loading}
          </Text>
        ) : (
          <EmptyState
            title={data && !data.ok ? bearerText(data.message, "saveOn") : S.loadFailed}
            action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />}
          />
        )
      ) : newHere ? (
        <Hero pose="guide" title={S.intro.title} body={S.intro.body}>
          <Button label={S.intro.cta} fullWidth loading={busy} onPress={() => save({ ...prefs, feeSavingEnabled: true })} />
          {note}
        </Hero>
      ) : (
        <>
          {on && !active ? (
            <Hero pose="seated" title={S.ready.title} body={S.ready.body}>
              {payOn ? (
                <Button label={S.ready.cta} fullWidth onPress={() => router.push(assistedOn ? "/pay-new" : "/pay-sheet")} />
              ) : null}
            </Hero>
          ) : null}
          <Card style={styles.section}>
            <View style={styles.toggle}>
              <View style={styles.grow}>
                <Text variant="bodyStrong">{S.enable}</Text>
                <Text variant="caption" color="textMuted">{S.enableHint}</Text>
              </View>
              <Switch
                accessibilityLabel={S.enable}
                value={on}
                disabled={busy}
                trackColor={{ true: colors.accentSolid, false: colors.borderStrong }}
                onValueChange={(value) => save({ ...prefs, feeSavingEnabled: value })}
              />
            </View>
            {on ? (
              <View style={styles.levels} accessibilityRole="radiogroup">
                <Text variant="label" color="textSecondary">{S.question}</Text>
                {ORDER.map((value) => {
                  const level = describe(value, levels);
                  const selected = prefs.threshold === value;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected, disabled: busy }}
                      accessibilityLabel={level.tag ? `${level.name}, ${level.tag}` : level.name}
                      accessibilityHint={level.hint}
                      disabled={busy}
                      onPress={() => { if (!selected) void save({ ...prefs, threshold: value }); }}
                      style={[styles.level, selected && styles.levelOn]}
                    >
                      <View style={[styles.radio, selected && styles.radioOn]}>
                        {selected ? <View style={styles.radioDot} /> : null}
                      </View>
                      <View style={styles.grow}>
                        <View style={styles.levelHead}>
                          <Text variant="bodyStrong">{level.name}</Text>
                          {level.tag ? <Badge variant="accent">{level.tag}</Badge> : null}
                        </View>
                        <Text variant="caption" color="textSecondary">{level.hint}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {note}
          </Card>
        </>
      )}

      {!active ? (
        <Card style={styles.section}>
          <View style={styles.grow}>
            <Text variant="heading" accessibilityRole="header">{S.example.title}</Text>
            <Text variant="label" color="textSecondary">{S.example.lead}</Text>
          </View>
          <FeeCompare
            oneFeeMinor={EXAMPLE.singleFeeMinor}
            partsFeeMinor={EXAMPLE.partsFeeMinor}
            keepMinor={EXAMPLE.keepMinor}
            parts={EXAMPLE.parts}
            partsLabel={S.example.split}
          />
        </Card>
      ) : null}

      <Disclosure key={`how.${newHere}`} title={S.howTitle} startOpen={false}>
        {S.how.map((step, i) => (
          <View key={step.title} style={styles.step}>
            <View style={styles.rail}>
              <View style={styles.number}><Text variant="caption" color="accent">{String(i + 1)}</Text></View>
              {i < S.how.length - 1 ? <View style={styles.line} /> : null}
            </View>
            <View style={[styles.grow, styles.stepText]}>
              <Text variant="bodyStrong">{step.title}</Text>
              <Text variant="label" color="textSecondary">{step.body}</Text>
            </View>
          </View>
        ))}
        <View style={styles.promise}>
          <Feather name="shield" size={18} color={colors.accent} />
          <Text variant="label" style={styles.grow}>{S.promise}</Text>
        </View>
      </Disclosure>

      <Disclosure key={`kinds.${newHere}`} title={S.kindsTitle} startOpen={false}>
        {S.kinds(formatRwf(settings.ekash_limit)).map((kind) => (
          <View key={kind.title} style={styles.kind}>
            <View style={styles.levelHead}>
              <Text variant="bodyStrong">{kind.title}</Text>
              <Badge>{kind.tag}</Badge>
            </View>
            <Text variant="label" color="textSecondary">{kind.body}</Text>
          </View>
        ))}
      </Disclosure>
    </Screen>
  );
}

/** Where you stand, with Fold beside the words that carry the message. */
function Hero({ pose, title, body, children }: { pose: FoldPose; title: string; body: string; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <FoldFigure pose={pose} height={132} enter />
      <Text variant="title" accessibilityRole="header" style={styles.centre}>{title}</Text>
      <Text color="textSecondary" style={styles.centre}>{body}</Text>
      {children}
    </View>
  );
}

function Disclosure({ title, startOpen, children }: { title: string; startOpen: boolean; children: ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(startOpen);
  return (
    <Card style={styles.disclosure}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={styles.disclosureHead}
      >
        <Text variant="heading" style={styles.grow}>{title}</Text>
        <Feather name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
      </Pressable>
      {open ? <View style={styles.disclosureBody}>{children}</View> : null}
    </Card>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  centre: { textAlign: "center" },
  hero: { alignItems: "center", gap: space[3], padding: space[5], borderRadius: 24, backgroundColor: c.accentBg },
  section: { gap: space[4], paddingVertical: space[4] },
  toggle: { flexDirection: "row", alignItems: "center", gap: space[3] },
  levels: { gap: space[2] },
  level: { flexDirection: "row", alignItems: "flex-start", gap: space[3], padding: space[3], minHeight: 64, borderRadius: radii.card, borderWidth: 1.5, borderColor: c.borderSubtle },
  levelOn: { borderColor: c.accent, backgroundColor: c.accentBg },
  levelHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.fieldBorder, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: c.accent },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.accent },
  disclosure: { paddingVertical: space[1] },
  disclosureHead: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 52 },
  disclosureBody: { paddingBottom: space[3] },
  step: { flexDirection: "row", gap: space[3] },
  rail: { alignItems: "center" },
  number: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.accentBg, alignItems: "center", justifyContent: "center" },
  line: { flex: 1, width: 2, backgroundColor: c.borderSubtle },
  stepText: { paddingBottom: space[4] },
  promise: { flexDirection: "row", gap: space[3], padding: space[3], borderRadius: radii.control, backgroundColor: c.background },
  kind: { gap: space[1], paddingVertical: space[2] },
}));
