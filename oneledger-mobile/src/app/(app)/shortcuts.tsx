import Feather from "@expo/vector-icons/Feather";
import * as ExpoLinking from "expo-linking";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, AppState, Linking, Platform, View } from "react-native";

import { Badge, Button, Card, Screen, StepWizard, Text } from "@/components/ds";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import {
  IOS_TROUBLESHOOTING,
  iosHealthDisplay,
  type IosDeviceStatus,
} from "@/features/ios-shortcuts/ios-health";
import { AutomationPreview, PermissionPreview, ShortcutTile } from "@/features/ios-shortcuts/previews";
import {
  AUTOMATIONS_URL,
  automationSteps,
  drawnHandMade,
  builtInAutomationSupported,
  CAPTURE_TEST_INPUT,
  connectPhase,
  IOS_GUIDE_STEPS,
  iosGuideStepNumber,
  OPEN_CAPTURE_SHORTCUT_URL,
  runShortcutUrl,
  SHORTCUTS_APP_URL,
  type IosGuideStep,
} from "@/features/ios-shortcuts/shortcuts";
import { onShortcutReturn, SHORTCUT_RETURN_PATHS } from "@/features/ios-shortcuts/shortcut-return";
import {
  clearIosDeviceCredentialId,
  clearPendingCheck,
  clearTrackingAgreed,
  loadIosDeviceCredentialId,
  loadIosSetupDone,
  loadPendingCheck,
  loadTrackingAgreed,
  saveIosDeviceCredentialId,
  saveIosSetupDone,
  savePendingCheck,
  saveTrackingAgreed,
  type PendingCheck,
} from "@/features/ios-shortcuts/store";
import { ShortcutsWalkthrough } from "@/features/ios-shortcuts/ShortcutsWalkthrough";
import { NO_WALLET } from "@/features/tracking/model";
import { AccountPicker } from "@/features/pairing/AccountPicker";
import { marked } from "@/features/pairing/marked";
import {
  disconnectIphone,
  getDeviceStatus,
  getPairingSessionStatus,
  getShortcutDeliveryStatus,
  listPairableAccounts,
  startPairingSession,
  type PairableAccount,
  type ShortcutDeliveryStatus,
} from "@/features/pairing/pairing";
import { useTrackingExit } from "@/features/tracking/exit";
import { getMessages, useMessages } from "@/i18n/messages";
import { config } from "@/lib/config";
import { formatDateTime } from "@/lib/kigali-time";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";
import { withTimeout } from "@/lib/with-timeout";

// Anywhere but a real iPhone this screen is a walkthrough only: it creates
// no pairing session on the server and cannot claim a connected device.
const PREVIEW_ONLY = Platform.OS !== "ios";

/** The shortcut we install carries its own automation, and this iPhone's iOS can use it. */
const hasBuiltInAutomation = () => config.shortcutHasAutomation && builtInAutomationSupported(Platform.Version);

/** Its switch is already offered while it is being added (3.3.0 and later). */
const asksWhileAdding = () => config.shortcutAsksAndSendsSender && hasBuiltInAutomation();

const POLL_MS = 3_000;
const DONE_POLL_MS = 5_000;
/** No answer for this long: say so and offer another try. Polling goes on. */
const STALLED_MS = 20_000;

/** Opens a URL, reporting failure instead of throwing (e.g. app not installed). */
async function open(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** Where Shortcuts comes back to. `+native-intent` reads these and tells this screen. */
const returnUrls = () => ({
  done: ExpoLinking.createURL(SHORTCUT_RETURN_PATHS.done),
  cancelled: ExpoLinking.createURL(SHORTCUT_RETURN_PATHS.cancelled),
  failed: ExpoLinking.createURL(SHORTCUT_RETURN_PATHS.failed),
});

/**
 * The connection this iPhone has, or the check it was in the middle of when
 * iOS closed OneLedger. A pairing that finished meanwhile is kept, not lost.
 */
async function findSetup(): Promise<{ id: string | null; check: PendingCheck | null }> {
  const pending = await loadPendingCheck();
  if (pending) {
    const session = await getPairingSessionStatus(pending.sessionId).catch(() => null);
    const phase = connectPhase(session?.status ?? null, pending.expiresAtIso, Date.now());
    if (phase === "waiting") return { id: null, check: pending };
    if (phase === "connected" && session?.deviceCredentialId) {
      await saveIosDeviceCredentialId(session.deviceCredentialId);
      await clearPendingCheck();
      return { id: session.deviceCredentialId, check: null };
    }
    await clearPendingCheck();
  }
  return { id: await loadIosDeviceCredentialId(true), check: null };
}

type Step = IosGuideStep | "done" | "disconnected";

// Automatic Tracking on iPhone (ADR 0019 §9) in three steps: add the
// shortcut, check it (which also connects this iPhone), turn it on. Every way
// in opens this screen, so the notice about what is sent is asked here.
export default function AutomaticTracking() {
  const m = useMessages();
  const userId = useSessionUserId();
  const [step, setStep] = useState<Step>("add");
  const [agreed, setAgreed] = useState(false);
  const [credentialId, setCredentialId] = useState<string | null>(null);
  const [pendingCheck, setPendingCheck] = useState<PendingCheck | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  // Coming back later: a live connection resumes at the first thing still
  // missing - the test, the last step, or nothing ("all set", once confirmed
  // or once a real message has arrived).
  useEffect(() => {
    let active = true;
    void (async () => {
      const said = await loadTrackingAgreed(userId);
      if (active) setAgreed(said);
      try {
        const resumed = await withTimeout(async () => {
          const { id, check } = await findSetup();
          if (check) return { id: null, check, next: "check" as Step };
          if (!id) return;
          const status = await getDeviceStatus(id);
          if (status?.status !== "active") return;
          const confirmed = (await loadIosSetupDone()) === id;
          const evidence = confirmed ? null : await getShortcutDeliveryStatus(id);
          if (!confirmed && !evidence) throw new Error("Tracking status unavailable");
          const next: Step = confirmed || evidence?.captureAt ? "done" : evidence?.testAt ? "turnOn" : "check";
          return { id, check: null, next };
        });
        if (!active) return;
        if (resumed) {
          setCredentialId(resumed.id);
          setPendingCheck(resumed.check);
          setStep((current) => (current === "add" ? resumed.next : current));
        }
      } catch {
        if (active) setRestoreError(true);
      } finally {
        if (active) setRestoring(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [restoreAttempt, userId]);

  // While this screen is open a return from Shortcuts never rebuilds it, even
  // when no check is running.
  useEffect(() => onShortcutReturn(() => {}), []);

  // Stable identities: the check step's polling effect depends on them.
  const handlePaired = useCallback((id: string) => {
    setCredentialId(id);
    setPendingCheck(null);
    void saveIosDeviceCredentialId(id).then(clearPendingCheck);
  }, []);
  const handleChecked = useCallback(() => setStep("turnOn"), []);

  function restart() {
    void clearIosDeviceCredentialId();
    void clearPendingCheck();
    setCredentialId(null);
    setPendingCheck(null);
    setStep("add");
  }

  function disconnected() {
    void clearIosDeviceCredentialId();
    void clearPendingCheck();
    void clearTrackingAgreed();
    setCredentialId(null);
    setPendingCheck(null);
    setAgreed(false);
    setStep("disconnected");
  }

  if (restoring || restoreError) return <Screen>
    <Text variant="heading">{m.connect.tracking.title}</Text>
    <Text accessibilityRole={restoreError ? "alert" : undefined}>{restoreError ? m.connect.iphone.loadFailed : m.connect.iphone.loadingSetup}</Text>
    {restoreError ? <Button label={m.common.tryAgain} onPress={() => { setRestoreError(false); setRestoring(true); setRestoreAttempt((attempt) => attempt + 1); }} /> : null}
  </Screen>;

  if (step === "disconnected") return <Disconnected />;
  if (!agreed && step !== "done") {
    return <ConsentStep onAgree={() => { setAgreed(true); void saveTrackingAgreed(userId); }} />;
  }
  if (step === "add") return <AddStep onNext={() => setStep("check")} />;
  if (step === "check") {
    return <CheckStep pairedId={credentialId} pending={pendingCheck} onPaired={handlePaired} onPassed={handleChecked} onAddAgain={restart} />;
  }
  if (step === "turnOn") {
    return (
      <TurnOnStep
        onDone={() => {
          if (credentialId) void saveIosSetupDone(credentialId);
          setStep("done");
        }}
      />
    );
  }
  return <AllSet credentialId={credentialId} onRestart={restart} onReview={() => setStep("turnOn")} onDisconnected={disconnected} />;
}

/** What leaves the phone, said before anything is set up. */
function ConsentStep({ onAgree }: { onAgree: () => void }) {
  const m = useMessages();
  const words = m.connect.iphone.consent;
  const exit = useTrackingExit();
  return (
    <Screen
      footer={
        <>
          <Button label={m.connect.connectPhone.notNow} variant="secondary" size="pinned" fullWidth onPress={exit} />
          <Button label={m.connect.connectPhone.agree} size="pinned" fullWidth onPress={onAgree} />
        </>
      }
    >
      <GuideAnchor id="recording-page">
        <Text variant="title" accessibilityRole="header">{words.title}</Text>
      </GuideAnchor>
      <Text>{config.shortcutAsksAndSendsSender ? words.sentWithSender : words.sent}</Text>
      <Text color="textSecondary">{config.shortcutAsksAndSendsSender ? words.keptWithSender : words.kept}</Text>
      <Button label={m.common.privacyPolicy} accessibilityRole="link" variant="ghost" onPress={() => router.push("/privacy-policy")} />
    </Screen>
  );
}

function StepFrame({ step, footer, children }: { step: IosGuideStep; footer: ReactNode; children: ReactNode }) {
  const m = useMessages();
  return (
    <Screen footer={footer}>
      {PREVIEW_ONLY ? <Badge variant="attention">{m.connect.iphone.walkthrough}</Badge> : null}
      <GuideAnchor id="recording-page">
        <StepWizard
          current={iosGuideStepNumber(step)}
          total={IOS_GUIDE_STEPS.length}
          title={IOS_GUIDE_STEPS[iosGuideStepNumber(step) - 1].title}
        />
      </GuideAnchor>
      {children}
    </Screen>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <Text variant="label" color="attention" accessibilityRole="alert">
      {children}
    </Text>
  );
}

function AddStep({ onNext }: { onNext: () => void }) {
  const words = useMessages().connect.iphone;
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  // What Apple shows differs by iOS and by release; the releases never checked get no picture.
  const drawn = drawnHandMade(Platform.Version);
  const walk = asksWhileAdding() ? "add" : drawn === 26 ? "add26" : drawn === 18 ? "add18" : builtInAutomationSupported(Platform.Version) ? "addPlain" : null;
  const url = config.combinedShortcutUrl;

  async function add() {
    const ok = await open(url);
    setFailed(!ok);
    if (ok) setOpened(true);
  }

  let footer: ReactNode;
  if (!url) {
    footer = (
      <Button label={words.setUpOnWeb} size="pinned" fullWidth onPress={() => void open(`${config.apiBaseUrl}/integrations/connections/pair`)} />
    );
  } else if (opened) {
    footer = (
      <>
        <Button label={words.openShortcutsAgain} variant="secondary" size="pinned" fullWidth onPress={() => void add()} />
        <Button label={words.added} size="pinned" fullWidth onPress={onNext} />
      </>
    );
  } else {
    footer = (
      <>
        <Button label={words.alreadyHave} variant="secondary" size="pinned" fullWidth onPress={onNext} />
        <Button label={words.addShortcut} size="pinned" fullWidth onPress={() => void add()} />
      </>
    );
  }

  return (
    <StepFrame step="add" footer={footer}>
      <Text color="textSecondary">
        {/* On iOS 18, Replace does replace. */}
        {hasBuiltInAutomation() || walk === "add26" ? marked(words.deleteOld) : ""}
        {marked(walk ? words.addSteps : words.tapAdd)}
      </Text>
      {walk ? <ShortcutsWalkthrough walk={walk} /> : <ShortcutTile />}
      {failed ? <Problem>{words.openFailed}</Problem> : null}
    </StepFrame>
  );
}

type Attempt =
  | { kind: "pairing"; pairing: PendingCheck; startedAt: number }
  | { kind: "testing"; credentialId: string; startedAt: number };

function CheckStep({
  pairedId,
  pending,
  onPaired,
  onPassed,
  onAddAgain,
}: {
  /** A connection made earlier whose test never passed: only test it. */
  pairedId: string | null;
  /** A check that was under way when iOS closed the app: go on waiting for it. */
  pending: PendingCheck | null;
  onPaired: (credentialId: string) => void;
  onPassed: () => void;
  onAddAgain: () => void;
}) {
  const m = useMessages();
  const words = m.connect.iphone;
  const [accounts, setAccounts] = useState<PairableAccount[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(() => pending ? { kind: "pairing", pairing: pending, startedAt: Date.now() } : null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  /** Why the running attempt cannot pass as it stands. */
  const [failure, setFailure] = useState<"open" | "expired" | "rejected" | "cancelled" | "failed" | null>(null);
  const [now, setNow] = useState(() => Date.now());
  /** When the person last came back: time spent in Shortcuts is not a stall. */
  const [returnedAt, setReturnedAt] = useState(0);
  /** A rejection already reported, so a retry is not failed by it again. */
  const reportedRejection = useRef<string | null>(null);
  /** The pairing session already acted on, so one redemption runs one test. */
  const redeemed = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    listPairableAccounts()
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          setAccountsError(result.message);
          setAccounts([]);
          return;
        }
        setAccounts(result.accounts);
        setSelectedId(result.accounts[0]?.id ?? null);
      })
      .catch(() => {
        if (!active) return;
        setAccountsError(getMessages().connect.iphone.accountsFailed);
        setAccounts([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const run = useCallback(async (input: string) => {
    if (!(await open(runShortcutUrl(input, returnUrls())))) setFailure("open");
  }, []);

  const test = useCallback(
    (credentialId: string) => {
      setFailure(null);
      setNow(Date.now());
      setAttempt({ kind: "testing", credentialId, startedAt: Date.now() });
      void run(CAPTURE_TEST_INPUT);
    },
    [run],
  );

  // Ask the server what really happened, while waiting and on the way back
  // from Shortcuts. Returning to the app is not proof by itself.
  useEffect(() => {
    if (!attempt) return;
    let active = true;
    const check = async () => {
      // The next run can only be opened from the foreground.
      if (AppState.currentState === "background") return;
      setNow(Date.now());
      if (attempt.kind === "pairing") {
        const result = await getPairingSessionStatus(attempt.pairing.sessionId).catch(() => null);
        if (!active) return;
        const phase = connectPhase(result?.status ?? null, attempt.pairing.expiresAtIso, Date.now());
        if (phase === "expired") setFailure("expired");
        if (phase !== "connected" || !result?.deviceCredentialId) return;
        if (redeemed.current === attempt.pairing.sessionId) return;
        redeemed.current = attempt.pairing.sessionId;
        onPaired(result.deviceCredentialId);
        // The test run reads the saved key and sends it, so iOS asks for
        // those permissions now and not later in the background.
        test(result.deviceCredentialId);
      } else {
        // This connection was created moments ago, so any accepted test on
        // it belongs to this setup.
        const evidence = await getShortcutDeliveryStatus(attempt.credentialId).catch(() => null);
        if (!active || !evidence) return;
        if (evidence.testAt) onPassed();
        else if (evidence.rejection && evidence.rejection.created_at !== reportedRejection.current) {
          reportedRejection.current = evidence.rejection.created_at;
          setFailure("rejected");
        }
      }
    };
    const timer = setInterval(check, POLL_MS);
    // Shortcuts says how the run ended. Ask the server first: the message may
    // have arrived even so. Only then say what went wrong.
    const stopListening = onShortcutReturn((outcome) => {
      setReturnedAt(Date.now());
      void check().then(() => {
        if (active && outcome !== "done") setFailure((current) => current ?? outcome);
      });
    });
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      setReturnedAt(Date.now());
      void check();
    });
    return () => {
      active = false;
      clearInterval(timer);
      stopListening();
      subscription.remove();
    };
  }, [attempt, onPaired, onPassed, test]);

  const testableId = attempt?.kind === "testing" ? attempt.credentialId : attempt ? null : pairedId;

  async function verify() {
    if (testableId) {
      test(testableId);
      return;
    }
    const account = accounts?.find((a) => a.id === selectedId);
    if (!account || starting) return;
    setStartError(null);
    if (PREVIEW_ONLY) {
      setStartError(words.openOnIphone);
      return;
    }
    setStarting(true);
    const started = await startPairingSession(account).catch(() => ({
      ok: false as const,
      message: words.startFailed,
    }));
    setStarting(false);
    if (!started.ok) {
      setStartError(started.message);
      return;
    }
    setFailure(null);
    setNow(Date.now());
    const check: PendingCheck = { sessionId: started.sessionId, expiresAtIso: started.expiresAtIso };
    // Saved before leaving the app, in case iOS closes it meanwhile.
    await savePendingCheck(check);
    setAttempt({ kind: "pairing", pairing: check, startedAt: Date.now() });
    await run(started.token);
  }

  const failed = !!attempt && (failure !== null || now - Math.max(attempt.startedAt, returnedAt) >= STALLED_MS);
  const checking = !!attempt && !failed;
  const noAccount = accounts !== null && accounts.length === 0;

  return (
    <StepFrame
      step="check"
      footer={
        <Button
          label={failed ? m.common.tryAgain : words.verify}
          size="pinned"
          fullWidth
          loading={starting || checking}
          disabled={!selectedId && !testableId}
          onPress={() => void verify()}
        />
      }
    >
      <Text color="textSecondary">
        {marked(words.permissions)}
      </Text>
      <PermissionPreview />
      {checking ? (
        <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">
          {attempt.kind === "pairing" ? words.connecting : words.checkingMessages}
        </Text>
      ) : pairedId && !attempt ? (
        <Text variant="label" color="textSecondary">{words.lastCheck}</Text>
      ) : null}
      {accounts && accounts.length > 1 && !attempt ? (
        <Card style={{ gap: space[3] }}>
          <Text variant="label" color="textSecondary">{m.connect.account.whichAccount}</Text>
          <AccountPicker accounts={accounts} selectedId={selectedId} onSelect={setSelectedId} />
        </Card>
      ) : null}
      {noAccount ? (
        <Problem>{accountsError ?? words.addAccountFirst}</Problem>
      ) : null}
      {startError ? <Problem>{startError}</Problem> : null}
      {failed ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="bodyStrong" accessibilityRole="alert">{words.couldNotCheck}</Text>
          <Text variant="label" color="textSecondary">
            {failure ? words.failures[failure] : words.heardNothing}
          </Text>
          <Button label={words.addAgain} variant="ghost" onPress={onAddAgain} />
        </Card>
      ) : null}
    </StepFrame>
  );
}

function NumberedSteps({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: space[3] }}>
      {steps.map((value, i) => (
        <View key={value} style={{ flexDirection: "row", gap: space[2] }}>
          <Text variant="bodyStrong" color="accent">{i + 1}.</Text>
          <View style={{ flex: 1 }}><Text>{marked(value)}</Text></View>
        </View>
      ))}
    </View>
  );
}

function ManualSteps() {
  return <NumberedSteps steps={automationSteps(Number.parseInt(String(Platform.Version), 10) || 0)} />;
}

function TurnOnStep({ onDone }: { onDone: () => void }) {
  const words = useMessages().connect.iphone;
  const bundled = hasBuiltInAutomation();
  const asked = asksWhileAdding();
  const handMade = bundled ? null : drawnHandMade(Platform.Version);
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showFind, setShowFind] = useState(false);
  const [showManual, setShowManual] = useState(false);
  /** The one button always opens the place the picture shows. */
  const toShortcut = bundled && showFind && !showManual;

  // The built-in automation is one switch in the Automation list, or on the
  // shortcut's own page. On iOS 26 and 18 one is made by hand from the same list.
  async function openShortcuts() {
    const ok = await open(!bundled && !handMade ? SHORTCUTS_APP_URL : toShortcut ? OPEN_CAPTURE_SHORTCUT_URL : AUTOMATIONS_URL);
    setFailed(!ok);
    if (ok) setOpened(true);
  }

  return (
    <StepFrame
      step="turnOn"
      footer={
        opened ? (
          <>
            <Button label={toShortcut ? words.openShortcut : words.openShortcutsAgain} variant="secondary" size="pinned" fullWidth onPress={() => void openShortcuts()} />
            <Button label={asked ? words.isOn : words.turnedOn} size="pinned" fullWidth onPress={onDone} />
          </>
        ) : (
          <>
            {/* A new automation can arrive switched off: don't invite a skip. */}
            {bundled ? null : <Button label={words.alreadyOn} variant="secondary" size="pinned" fullWidth onPress={onDone} />}
            <Button label={toShortcut ? words.openShortcut : words.openShortcuts} size="pinned" fullWidth onPress={() => void openShortcuts()} />
          </>
        )
      }
    >
      {bundled ? (
        <>
          {/* One picture at a time: looking for the switch replaces the first one. */}
          {showManual ? <ManualSteps /> : showFind ? <ShortcutsWalkthrough key="editor" walk="editor" /> : (
            <>
              {/* It may be green already: never tell those people to tap it. */}
              <Text color="textSecondary">{marked(asked ? words.checkOn : words.startsOff)}</Text>
              <ShortcutsWalkthrough key="list" walk={asked ? "check" : "list"} />
            </>
          )}
          <Button label={showFind ? words.hideSteps : words.cantFindSwitch} variant="ghost" onPress={() => { setShowFind((v) => !v); setShowManual(false); }} />
          {showFind && !showManual ? <Button label={words.noAutomation} variant="ghost" onPress={() => setShowManual(true)} /> : null}
        </>
      ) : handMade ? (
        <ShortcutsWalkthrough walk={handMade === 18 ? "make18" : "make"} />
      ) : (
        <>
          <ManualSteps />
          <AutomationPreview />
        </>
      )}
      {failed ? <Problem>{words.openShortcutsFailed}</Problem> : null}
    </StepFrame>
  );
}

/** The key is off. Only the person can remove the Shortcut itself, so say how. */
function Disconnected() {
  const m = useMessages();
  const words = m.connect.iphone;
  const exit = useTrackingExit();
  const [failed, setFailed] = useState(false);
  return (
    <Screen
      footer={
        <>
          <Button label={words.openShortcuts} variant="secondary" size="pinned" fullWidth onPress={() => void open(SHORTCUTS_APP_URL).then((ok) => setFailed(!ok))} />
          <Button label={m.common.done} size="pinned" fullWidth onPress={exit} />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header">{words.trackingOff}</Text>
      <Text>{words.disconnect.done}</Text>
      <Text color="textSecondary">{marked(words.disconnect.removeShortcut)}</Text>
      {failed ? <Problem>{words.openShortcutsFailed}</Problem> : null}
    </Screen>
  );
}

function AllSet({
  credentialId,
  onRestart,
  onReview,
  onDisconnected,
}: {
  credentialId: string | null;
  onRestart: () => void;
  onReview: () => void;
  onDisconnected: () => void;
}) {
  const { colors } = useTheme();
  const m = useMessages();
  const words = m.connect.iphone;
  const [device, setDevice] = useState<IosDeviceStatus | null>(null);
  const [delivery, setDelivery] = useState<ShortcutDeliveryStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [showHelp, setShowHelp] = useState(false);
  const [statusError, setStatusError] = useState(false);
  const [checking, setChecking] = useState(!!credentialId);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectFailed, setDisconnectFailed] = useState(false);

  async function disconnect(id: string) {
    setDisconnecting(true);
    setDisconnectFailed(false);
    const ok = await withTimeout(() => disconnectIphone(id)).catch(() => false);
    setDisconnecting(false);
    if (ok) onDisconnected();
    else setDisconnectFailed(true);
  }

  function confirmDisconnect(id: string) {
    Alert.alert(words.disconnect.question, words.disconnect.body, [
      { text: m.common.cancel, style: "cancel" },
      { text: words.disconnect.confirm, style: "destructive", onPress: () => void disconnect(id) },
    ]);
  }

  useEffect(() => {
    if (!credentialId) return;
    let active = true;
    let inFlight = false;
    const check = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const [status, evidence] = await withTimeout(() => Promise.all([
          getDeviceStatus(credentialId),
          getShortcutDeliveryStatus(credentialId),
        ]));
        if (!active) return;
        setStatusError(!status || !evidence);
        setDevice(status);
        setDelivery(evidence);
        setNow(Date.now());
      } catch {
        if (active) setStatusError(true);
      } finally {
        inFlight = false;
        if (active) setChecking(false);
      }
    };
    void check();
    const timer = setInterval(check, DONE_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [credentialId, checkAttempt]);

  const health = device ? iosHealthDisplay(device, now) : null;
  const disconnected = !!device && device.status !== "active";
  const noWallet = delivery?.rejection?.reason_code === NO_WALLET;
  const rejected = delivery?.rejection && Date.parse(delivery.rejection.created_at) > Date.parse(delivery.captureAt ?? "1970-01-01");

  return (
    <Screen
      footer={
        <>
          {disconnected ? null : <Button label={words.restart} variant="secondary" size="pinned" fullWidth onPress={onRestart} />}
          <Button label={disconnected ? m.connect.tracking.setUpAgain : m.common.done} size="pinned" fullWidth onPress={disconnected ? onRestart : () => router.back()} />
        </>
      }
    >
      <GuideAnchor id="recording-page">
        <View style={{ gap: space[3], paddingTop: space[6] }}>
          <Feather name={checking ? "clock" : disconnected || statusError || rejected ? "alert-circle" : "check-circle"} size={64} color={checking ? colors.textMuted : disconnected || statusError || rejected ? colors.attention : colors.moneyPositive} />
          <Text variant="title" accessibilityRole="header">{checking ? words.checkingTracking : disconnected ? words.trackingOff : rejected ? words.trackingAttention : statusError ? words.setupComplete : words.allSet}</Text>
          <Text color="textSecondary">
            {disconnected && health ? health.detail : words.completeDetail}
          </Text>
        </View>
      </GuideAnchor>
      {statusError ? <Card style={{ gap: space[3] }}>
        <Text accessibilityRole="alert">{words.statusFailed}</Text>
        <Button label={words.checkAgain} variant="secondary" onPress={() => setCheckAttempt((attempt) => attempt + 1)} />
      </Card> : null}
      {rejected ? <Card style={{ gap: space[3] }}>
        <Text accessibilityRole="alert">{noWallet ? words.rejectedNoWallet : words.rejected}</Text>
        {noWallet
          ? <Button label={words.addWallet} variant="secondary" onPress={() => router.push("/accounts")} />
          : <Button label={words.reviewForwarding} variant="secondary" onPress={onReview} />}
      </Card> : null}
      {disconnected ? null : (
        <Card>
          <Text variant="label" color="textSecondary">
            {delivery?.captureAt
              ? words.lastReceived(formatDateTime(delivery.captureAt))
              : words.nextWillConfirm}
          </Text>
        </Card>
      )}
      <Button label={showHelp ? words.hideHelp : words.notWorking} variant="ghost" onPress={() => setShowHelp((v) => !v)} />
      {showHelp ? (
        <Card style={{ gap: space[3] }}>
          {IOS_TROUBLESHOOTING.map((item) => (
            <View key={item.problem} style={{ gap: 2 }}>
              <Text variant="bodyStrong">{item.problem}</Text>
              <Text variant="label" color="textSecondary">{item.fix}</Text>
            </View>
          ))}
          <Button label={words.reviewLast} variant="secondary" fullWidth onPress={onReview} />
        </Card>
      ) : null}
      {credentialId && !disconnected ? (
        <Button label={words.disconnect.action} variant="ghost" loading={disconnecting} onPress={() => confirmDisconnect(credentialId)} />
      ) : null}
      {disconnectFailed ? <Problem>{words.disconnect.failed}</Problem> : null}
    </Screen>
  );
}
