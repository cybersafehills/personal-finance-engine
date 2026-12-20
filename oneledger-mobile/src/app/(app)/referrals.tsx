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
import { formatDayMonth } from "@/lib/kigali-time";
import { haptic } from "@/motion/haptics";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { radii, space } from "@/theme/tokens";
import {
  CREDITS_USE, creditsLine, creditsOf, daysOf, earnedDays, invitationText, nextMilestone, offerRules, qualifyText, referralCodeFrom, rewardPlanLabel,
  rewardState, rewardTitle, shareMessage, shareText, spacedCode, type ReferralInvitation, type ReferralOffer, type ReferralSummary,
} from "../../../../web/shared/referrals";

const WEBSITE = "https://www.oneledger.me";
const formatDay = (iso: string) => `${formatDayMonth(iso)} ${new Date(Date.parse(iso) + 7_200_000).getUTCFullYear()}`;
const PROBLEMS: Record<Exclude<ApplyResult, "recorded">, string> = {
  unrecognised: "That doesn’t look like a OneLedger code. Codes have 8 letters and numbers.",
  refused: "That code can’t be used. It may be from an old offer, or your account may not be new enough.",
  offline: "We couldn’t check that code. Check your connection and try again.",
};

/**
 * Invite friends: what you can earn, your code, how your friends are doing (numbers only, never who)
 * and the free days you have. A new person also enters a friend's code here.
 */
function InviteFriends() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const load = useCallback(() => loadReferrals(), []);
  const { data, loading, error, refresh } = useQuery(load, { cacheKey: REFERRALS_KEY });
  return (
    <Screen>
      {/* An invitation link opens this page with nothing behind it, so it needs its own way out. */}
      <ScreenHeader title="Invite friends" action={router.canGoBack() ? undefined : <Button label="Done" variant="ghost" size="sm" onPress={() => router.replace("/")} />} />
      {loading && !data ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading invitations" style={layout.stack}>
          <SkeletonBlock height={260} radius={radii.card} /><SkeletonBlock height={130} radius={radii.card} /><SkeletonBlock height={160} radius={radii.card} />
        </View>
      ) : !data ? (
        <EmptyState title="Invitations couldn’t load" description={error ?? undefined} action={<Button label="Try again" onPress={refresh} />} />
      ) : <>
        {error ? <Text variant="caption" color="attention" accessibilityRole="alert">{error}</Text> : null}
        {/* The giveaway at a glance, only while a campaign with a reward is running. */}
        <GiveawayBanner summary={data} />
        {data.invitation ? <Invitation invitation={data.invitation} /> : null}
        {data.canApply ? <EnterCode offer={data.offer} initial={typeof code === "string" ? code : ""} onDone={refresh} /> : code && !data.invitation ? (
          <Card><Text>Codes are for people who are new to OneLedger. You can still invite friends of your own.</Text></Card>
        ) : null}
        <Invite summary={data} />
        {data.offer ? <HowItWorks offer={data.offer} /> : null}
        {data.available ? <Friends summary={data} /> : null}
        {data.rewards.length ? (
          <ListGroup title={`Free days earned: ${earnedDays(data.rewards)}`}>
            {data.rewards.map((reward) => <ListRow key={reward.id} icon="gift" label={rewardTitle(reward)} hint={rewardState(reward, formatDay)} />)}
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
  if (server === "on" || (remembered && server !== "off")) return <InviteFriends />;
  return server === "asking" ? <Screen>{null}</Screen> : <Redirect href="/" />;
}

/** The offer, the code and the ways to pass it on. */
function Invite({ summary }: { summary: ReferralSummary }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [qr, setQr] = useState(false);
  const [problem, setProblem] = useState(false);
  const { offer, code, url } = summary;
  async function share() {
    setProblem(false);
    // iOS shows a link passed on its own as a card with a picture and title; Android only sends text.
    const content = !code ? { message: `I use OneLedger to keep track of my money. Have a look: ${WEBSITE}` }
      : Platform.OS === "ios" && url ? { message: shareText(summary), url } : { message: shareMessage(summary) };
    try { await Share.share(content); } catch { setProblem(true); }
  }
  return (
    <View style={styles.hero}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 1 1" preserveAspectRatio="none" pointerEvents="none">
        <Defs><LinearGradient id="inviteHero" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.heroStart} /><Stop offset="1" stopColor={colors.heroEnd} /></LinearGradient></Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#inviteHero)" />
      </Svg>
      <View style={styles.heroIcon}><Feather name="gift" size={22} color={colors.onSolid} /></View>
      <Text variant="title" color="onSolid" accessibilityRole="header">{offer ? "Your invitation" : "Share OneLedger"}</Text>
      <Text style={styles.heroText}>{offer ? offer.message ?? "When a friend gets going, the free days are added for you." : "No offer is running right now, but you can still tell someone about OneLedger."}</Text>
      {code ? (
        <View accessible accessibilityLabel={`Your code: ${code.split("").join(" ")}`} style={styles.code}>
          <Text variant="caption" style={styles.heroText}>Your code</Text>
          <Text selectable variant={code.length === 8 ? "display" : "label"} color="onSolid" style={code.length === 8 ? styles.codeText : undefined}>{spacedCode(code)}</Text>
          <Text variant="caption" style={styles.heroHint}>Press and hold to copy</Text>
        </View>
      ) : null}
      <Button label={code ? "Share invite link" : "Share OneLedger"} fullWidth onPress={() => void share()} />
      {url ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: qr }} onPress={() => { haptic("selection"); setQr(!qr); }} style={styles.qrToggle}>
          <Feather name="maximize" size={18} color={colors.onSolid} />
          <Text variant="bodyStrong" color="onSolid">{qr ? "Hide QR code" : "Show QR code"}</Text>
        </Pressable>
      ) : null}
      {url && qr ? (
        <View testID="invite-qr" style={styles.qrCard}>
          <QrCode value={url} size={248} branded label="QR code for your OneLedger invitation" />
          <Text variant="label" color="textSecondary" style={styles.center}>Your friend points their phone camera here to open your invitation.</Text>
        </View>
      ) : null}
      {problem ? <Text color="onSolid" accessibilityRole="alert">Sharing isn’t available right now. Press and hold your code to copy it.</Text> : null}
    </View>
  );
}

function HowItWorks({ offer }: { offer: ReferralOffer }) {
  const styles = useStyles();
  const plan = rewardPlanLabel(offer.plan);
  const first = offer.maxRewards === 1 ? " for your first friend" : "";
  // Say plainly what the friends after the free-days limit bring.
  const credits = creditsLine(offer);
  const after = credits ? ` ${credits} ${CREDITS_USE}`
    : offer.referrerDays && offer.maxRewards > 0 ? ` Friends after your ${offer.maxRewards === 1 ? "first" : `first ${offer.maxRewards}`} still get their days, but don't add to yours.` : "";
  const reward = offer.referrerDays && offer.friendDays ? `You get ${daysOf(offer.referrerDays)} of ${plan}${first}, and every friend gets ${daysOf(offer.friendDays)}.${after}`
    : offer.referrerDays ? `You get ${daysOf(offer.referrerDays)} of ${plan}${first}.` : `They get ${daysOf(offer.friendDays)} of ${plan}.`;
  const steps: [string, string][] = [
    ["Share your code", "Send it to someone who is new to OneLedger."],
    ["They join and use it", `Your friend adds your code, then they ${qualifyText(offer)}.`],
    [credits ? "Days and credits are added" : "The free days are added", `${reward} There is nothing to claim.`],
  ];
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">How it works</Text>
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
  const bonus = s.offer ? nextMilestone(s.offer, s.counted) : null;
  // A summary saved on the phone by an older version has no credits.
  const credits = s.credits ?? { remaining: 0, earned: 0, nextExpiry: null };
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">Your friends</Text>
      <View style={layout.row}>
        {([["Joined", s.joined], ["Getting started", s.waiting], ["Counted", s.counted]] as const).map(([label, n]) => (
          <View key={label} accessible accessibilityLabel={`${label}: ${n}`} style={layout.stat}>
            <Text variant="title" tabular>{n}</Text><Text variant="caption" color="textSecondary" style={layout.center}>{label}</Text>
          </View>
        ))}
      </View>
      {bonus ? <Meter label={`Bonus: ${daysOf(bonus.days)} more at ${bonus.friends} friends`} value={s.counted} of={bonus.friends} /> : null}
      {credits.earned > 0 ? (
        <View accessible style={layout.credits}>
          <Text variant="bodyStrong">{`${creditsOf(credits.remaining)} to use`}</Text>
          <Text variant="caption" color="textSecondary">
            {credits.remaining > 0 && credits.nextExpiry ? `For statements, reports and more. The next expire on ${formatDay(credits.nextExpiry)}.` : `You've earned ${creditsOf(credits.earned)} from friends.`}
          </Text>
        </View>
      ) : null}
      <Text variant="caption" color="textMuted">We never tell you who joined or what they do with their money.</Text>
    </Card>
  );
}

function Meter({ label, value, of }: { label: string; value: number; of: number }) {
  const shown = Math.min(value, of);
  return (
    <View style={layout.meter}>
      <View style={layout.row}><Text variant="label" color="textSecondary" style={layout.grow}>{label}</Text><Text variant="label" tabular>{shown} of {of}</Text></View>
      <ProgressBar fraction={of ? shown / of : 0} label={`${label}, ${shown} of ${of}`} />
    </View>
  );
}

/** How the person who was invited is doing. Only they see this. */
function Invitation({ invitation: i }: { invitation: ReferralInvitation }) {
  const { title, detail } = invitationText(i);
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">{title}</Text>
      <Text color="textSecondary">{detail}</Text>
      {i.status === "attributed" && i.rewards ? <>
        <Meter label="Transactions recorded" value={i.transactions} of={i.transactionsNeeded} />
        <Meter label="Days used" value={i.activeDays} of={i.activeDaysNeeded} />
        {i.until ? <Text variant="caption" color="textMuted">You have until {formatDay(i.until)}.</Text> : null}
      </> : null}
    </Card>
  );
}

function EnterCode({ offer, initial, onDone }: { offer: ReferralOffer | null; initial: string; onDone(): void }) {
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
    if (result === "recorded") { haptic("success"); onDone(); } else { haptic("warning"); setProblem(PROBLEMS[result]); }
  }
  return (
    <Card style={layout.stack}>
      <Text variant="heading" accessibilityRole="header">Did someone invite you?</Text>
      <Text color="textSecondary">{offer?.friendDays ? `Enter their code to earn ${daysOf(offer.friendDays)} of ${rewardPlanLabel(offer.plan)}.` : "Enter their code so we know who to thank."}</Text>
      <TextField label="Who invited you" value={value} onChangeText={(text) => { setValue(text); setProblem(undefined); }} placeholder="K7MP 2QXR" help="Their code, or paste the whole link." error={problem}
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" spellCheck={false} maxLength={400} onSubmitEditing={() => void apply()} />
      <Button label="Use code" variant="secondary" fullWidth loading={busy} disabled={!value.trim()} onPress={() => void apply()} />
    </Card>
  );
}

function Rules({ offer }: { offer: ReferralOffer }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={layout.rulesHead}>
        <Text variant="heading" style={layout.grow}>The rules</Text><Feather name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
      </Pressable>
      {open ? <View style={layout.rules}>{offerRules(offer, formatDay).map((rule): ReactNode => <Text key={rule} variant="label" color="textSecondary" style={layout.regular}>{rule}</Text>)}</View> : null}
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
