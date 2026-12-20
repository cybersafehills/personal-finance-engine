import Feather from "@expo/vector-icons/Feather";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Platform, Pressable, Share, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Button, Card, EmptyState, ListGroup, ListRow, ProgressBar, QrCode, Screen, ScreenHeader, SkeletonBlock, Text, TextField } from "@/components/ds";
import { fetchMoreFlags } from "@/api/mobile-api";
import { useMoreFlags } from "@/features/more/flags-cache";
import { applyReferral, loadReferrals, type ApplyResult } from "@/features/referrals/actions";
import { REFERRALS_KEY } from "@/features/referrals/InviteRow";
import { GiveawayBanner } from "@/features/partners/house";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDayMonth } from "@/lib/kigali-time";
import { haptic } from "@/motion/haptics";
import { withAlpha } from "@/theme/alpha";
import { ClassicPaletteScope, makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { radii, space } from "@/theme/tokens";
import {
  earnedDays, nextMilestone, referralCodeFrom, spacedCode, type ReferralInvitation, type ReferralOffer, type ReferralSummary,
} from "../../../../web/shared/referrals";

const WEBSITE = "https://www.oneledger.me";
const formatDay = (iso: string) => `${formatDayMonth(iso)} ${new Date(Date.parse(iso) + 7_200_000).getUTCFullYear()}`;

/**
 * Invite friends: what you can earn, your code, how your friends are doing (numbers only, never who)
 * and the free days you have. A new person also enters a friend's code here.
 */
function InviteFriends() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const all = useMessages();
  const m = all.growth.referrals;
  const load = useCallback(() => loadReferrals(), []);
  const { data, loading, error, refresh } = useQuery(load, { cacheKey: REFERRALS_KEY });
  return (
    <Screen>
      {/* An invitation link opens this page with nothing behind it, so it needs its own way out. */}
      <ScreenHeader title={m.title} action={router.canGoBack() ? undefined : <Button label={all.common.done} variant="ghost" size="sm" onPress={() => router.replace("/")} />} />
      {loading && !data ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={m.loading} style={layout.stack}>
          <SkeletonBlock height={260} radius={radii.card} /><SkeletonBlock height={130} radius={radii.card} /><SkeletonBlock height={160} radius={radii.card} />
        </View>
      ) : !data ? (
        <EmptyState title={m.loadFailed} description={error ?? undefined} action={<Button label={all.common.tryAgain} onPress={refresh} />} />
      ) : <>
        {error ? <Text variant="caption" color="attention" accessibilityRole="alert">{error}</Text> : null}
        {/* The giveaway at a glance, only while a campaign with a reward is running. */}
        <GiveawayBanner summary={data} />
        {data.invitation ? <Invitation invitation={data.invitation} /> : null}
        {data.canApply ? <EnterCode offer={data.offer} initial={typeof code === "string" ? code : ""} onDone={refresh} /> : code && !data.invitation ? (
          <Card><Text>{m.codesForNew}</Text></Card>
        ) : null}
        <Invite summary={data} />
        {data.offer ? <HowItWorks offer={data.offer} /> : null}
        {data.available ? <Friends summary={data} /> : null}
        {data.rewards.length ? (
          <ListGroup title={m.earned(earnedDays(data.rewards))}>
            {data.rewards.map((reward) => <ListRow key={reward.id} icon="gift" label={m.rewardTitle(reward)} hint={m.rewardState(reward, formatDay)} />)}
          </ListGroup>
        ) : null}
        {data.offer ? <Rules offer={data.offer} /> : null}
      </>}
    </Screen>
  );
}

/**
 * More hides Invite friends while the server has it off, but a link can still open this page: then it
 * goes Home and shows nothing. A remembered "on" opens at once; a remembered "off" may be old, so ask.
 */
export default function Referrals() {
  const remembered = useMoreFlags()?.referrals === true;
  const [server, setServer] = useState<"asking" | "on" | "off" | "unreachable">("asking");
  useEffect(() => {
    let live = true;
    void fetchMoreFlags().catch(() => null).then((flags) => { if (live) setServer(!flags ? "unreachable" : flags.referrals === true ? "on" : "off"); });
    return () => { live = false; };
  }, []);
  // Invite friends looks the same in Classic and Minimal.
  if (server === "on" || (remembered && server !== "off")) return <ClassicPaletteScope><InviteFriends /></ClassicPaletteScope>;
  return server === "asking" ? <Screen>{null}</Screen> : <Redirect href="/" />;
}

/** The offer, the code and the ways to pass it on. */
function Invite({ summary }: { summary: ReferralSummary }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages().growth.referrals;
  const [qr, setQr] = useState(false);
  const [problem, setProblem] = useState(false);
  const { offer, code, url } = summary;
  async function share() {
    setProblem(false);
    // iOS shows a link passed on its own as a card with a picture and title; Android only sends text.
    const content = !code ? { message: m.plainShare(WEBSITE) }
      : Platform.OS === "ios" && url ? { message: m.shareText(summary), url } : { message: m.shareMessage(summary) };
    try { await Share.share(content); } catch { setProblem(true); }
  }
  return (
    <View style={styles.hero}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 1 1" preserveAspectRatio="none" pointerEvents="none">
        <Defs><LinearGradient id="inviteHero" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.heroStart} /><Stop offset="1" stopColor={colors.heroEnd} /></LinearGradient></Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#inviteHero)" />
      </Svg>
      <View style={styles.heroIcon}><Feather name="gift" size={22} color={colors.onSolid} /></View>
      <Text variant="title" color="onSolid" accessibilityRole="header">{!offer ? m.shareOneLedger : offer.referrerDays || offer.friendDays ? m.yourInvitation : m.offerTitle(offer)}</Text>
      <Text style={styles.heroText}>{offer ? offer.message ?? m.offerBlurb(offer) : m.noOffer}</Text>
      {code ? (
        <View accessible accessibilityLabel={m.yourCodeLabel(code.split("").join(" "))} style={styles.code}>
          <Text variant="caption" style={styles.heroText}>{m.yourCode}</Text>
          <Text selectable variant={code.length === 8 ? "display" : "label"} color="onSolid" style={code.length === 8 ? styles.codeText : undefined}>{spacedCode(code)}</Text>
          <Text variant="caption" style={styles.heroHint}>Press and hold to copy</Text>
        </View>
      ) : null}
      <Button label={code ? m.shareInvitation : m.shareOneLedger} fullWidth onPress={() => void share()} />
      {url ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: qr }} onPress={() => { haptic("selection"); setQr(!qr); }} style={styles.qrToggle}>
          <Feather name="maximize" size={18} color={colors.onSolid} />
          <Text variant="bodyStrong" color="onSolid">{qr ? m.hideQr : m.showQr}</Text>
        </Pressable>
      ) : null}
      {url && qr ? (
        <View testID="invite-qr" style={styles.qrCard}>
          <QrCode value={url} size={248} branded label={m.qrLabel} />
          <Text variant="label" color="textSecondary" style={styles.center}>{m.qrCaption}</Text>
        </View>
      ) : null}
      {problem ? <Text color="onSolid" accessibilityRole="alert">{m.shareFailed}</Text> : null}
    </View>
  );
}

function HowItWorks({ offer }: { offer: ReferralOffer }) {
  const styles = useStyles();
  const m = useMessages().growth.referrals;
  // Say plainly what the friends after the free-days limit bring.
  const credits = m.creditsLine(offer);
  const steps: [string, string][] = offer.credits ? m.creditSteps(offer) : [
    [m.shareCode, m.shareCodeDetail],
    [m.theyJoin, m.theyJoinDetail(m.qualifyText(offer))],
    [credits ? m.daysAndCredits : m.daysAdded, m.daysAddedDetail(m.stepReward(offer))],
  ];
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">{m.howItWorks}</Text>
      {steps.map(([title, detail], i) => (
        <View key={title} accessible style={layout.step}>
          <View style={styles.number}><Text variant="label" color="accent">{i + 1}</Text></View>
          <View style={layout.grow}><Text variant="bodyStrong">{title}</Text><Text variant="label" color="textSecondary" style={layout.regular}>{detail}</Text></View>
        </View>
      ))}
    </Card>
  );
}

function Friends({ summary: s }: { summary: ReferralSummary }) {
  const m = useMessages().growth.referrals;
  const bonus = s.offer ? nextMilestone(s.offer, s.counted) : null;
  // A summary saved on the phone by an older version has no credits.
  const credits = s.credits ?? { remaining: 0, earned: 0, nextExpiry: null };
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">{m.yourFriends}</Text>
      <View style={layout.row}>
        {([[m.joined, s.joined], [m.gettingStarted, s.waiting], [m.counted, s.counted]] as const).map(([label, n]) => (
          <View key={label} accessible accessibilityLabel={m.statLabel(label, n)} style={layout.stat}>
            <Text variant="title" tabular>{n}</Text><Text variant="caption" color="textSecondary" style={layout.center}>{label}</Text>
          </View>
        ))}
      </View>
      {bonus ? <Meter label={m.bonus(m.daysOf(bonus.days), bonus.friends)} value={s.counted} of={bonus.friends} /> : null}
      {credits.earned > 0 ? (
        <View accessible style={layout.credits}>
          <Text variant="bodyStrong">{m.creditsToUse(credits.remaining)}</Text>
          <Text variant="caption" color="textSecondary">
            {credits.remaining > 0 && credits.nextExpiry ? m.creditsNext(formatDay(credits.nextExpiry)) : m.creditsEarned(credits.earned)}
          </Text>
        </View>
      ) : null}
      <Text variant="caption" color="textMuted">{m.neverTell}</Text>
    </Card>
  );
}

function Meter({ label, value, of }: { label: string; value: number; of: number }) {
  const m = useMessages().growth.referrals;
  const shown = Math.min(value, of);
  return (
    <View style={layout.meter}>
      <View style={layout.row}><Text variant="label" color="textSecondary" style={layout.grow}>{label}</Text><Text variant="label" tabular>{m.of(shown, of)}</Text></View>
      <ProgressBar fraction={of ? shown / of : 0} label={m.meterLabel(label, shown, of)} />
    </View>
  );
}

/** How the person who was invited is doing. Only they see this. */
function Invitation({ invitation: i }: { invitation: ReferralInvitation }) {
  const m = useMessages().growth.referrals;
  const { title, detail } = m.invitationText(i);
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">{title}</Text>
      <Text color="textSecondary">{detail}</Text>
      {i.status === "attributed" && i.rewards ? <>
        <Meter label={m.transactionsRecorded} value={i.transactions} of={i.transactionsNeeded} />
        <Meter label={m.daysUsed} value={i.activeDays} of={i.activeDaysNeeded} />
        {i.until ? <Text variant="caption" color="textMuted">{m.until(formatDay(i.until))}</Text> : null}
      </> : null}
    </Card>
  );
}

function EnterCode({ offer, initial, onDone }: { offer: ReferralOffer | null; initial: string; onDone(): void }) {
  const m = useMessages().growth.referrals;
  const found = referralCodeFrom(initial);
  const [value, setValue] = useState(found ? spacedCode(found) : "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | undefined>();
  async function apply() {
    if (busy) return;
    setBusy(true);
    setProblem(undefined);
    const result = await applyReferral(value).catch((): ApplyResult => "offline");
    setBusy(false);
    if (result === "recorded") { haptic("success"); onDone(); } else { haptic("warning"); setProblem(m.problems[result]); }
  }
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">{m.invited}</Text>
      <Text color="textSecondary">{offer?.friendDays ? m.enterToEarn(m.daysOf(offer.friendDays), m.planLabel(offer.plan)) : m.enterToThank}</Text>
      <TextField label={m.whoInvited} value={value} onChangeText={(text) => { setValue(text); setProblem(undefined); }} placeholder="K7MP 2QXR" help={m.codeHelp} error={problem}
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" spellCheck={false} maxLength={400} onSubmitEditing={() => void apply()} />
      <Button label={m.useCode} variant="secondary" fullWidth loading={busy} disabled={!value.trim()} onPress={() => void apply()} />
    </Card>
  );
}

function Rules({ offer }: { offer: ReferralOffer }) {
  const { colors } = useTheme();
  const m = useMessages().growth.referrals;
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={layout.rulesHead}>
        <Text variant="heading" style={layout.grow}>{m.rules}</Text><Feather name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
      </Pressable>
      {open ? <View style={layout.rules}>{m.offerRules(offer, formatDay).map((rule): ReactNode => <Text key={rule} variant="label" color="textSecondary" style={layout.regular}>{rule}</Text>)}</View> : null}
    </Card>
  );
}

const layout = StyleSheet.create({
  stack: { gap: space[3] },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  grow: { flex: 1 },
  center: { textAlign: "center" },
  regular: { fontFamily: fonts.regular },
  credits: { gap: 2 },
  stat: { flex: 1, alignItems: "center", gap: 2 },
  step: { flexDirection: "row", gap: space[3] },
  meter: { gap: space[1] },
  rulesHead: { minHeight: 44, flexDirection: "row", alignItems: "center" },
  rules: { gap: space[2], paddingBottom: space[2] },
});

const useStyles = makeStyles((colors) => StyleSheet.create({
  hero: { borderRadius: 28, borderCurve: "continuous", overflow: "hidden", backgroundColor: colors.heroStart, padding: space[5], gap: space[3] },
  heroIcon: { width: 44, height: 44, borderRadius: 14, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: withAlpha(colors.onSolid, 0.16) },
  heroText: { color: withAlpha(colors.onSolid, 0.88) },
  code: { alignItems: "center", gap: 2, paddingVertical: space[3], borderRadius: radii.card, borderCurve: "continuous", borderWidth: 1, borderStyle: "dashed", borderColor: withAlpha(colors.onSolid, 0.45), backgroundColor: withAlpha(colors.onSolid, 0.08) },
  codeText: { letterSpacing: 3 },
  heroHint: { color: withAlpha(colors.onSolid, 0.64) },
  qrToggle: { minHeight: 48, flexDirection: "row", gap: space[2], alignItems: "center", justifyContent: "center", borderRadius: radii.pill, borderWidth: 1, borderColor: withAlpha(colors.onSolid, 0.4) },
  qrCard: { alignItems: "center", gap: space[3], padding: space[4], borderRadius: radii.card, borderCurve: "continuous", backgroundColor: colors.surface },
  center: { textAlign: "center" },
  number: { width: 28, height: 28, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentBg },
}));
