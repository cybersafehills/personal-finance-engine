import Feather from "@expo/vector-icons/Feather";
import * as ExpoLinking from "expo-linking";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Linking, Platform, View } from "react-native";

import { Badge, Button, Card, Screen, StepWizard, Text } from "@/components/ds";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import {
  IOS_TROUBLESHOOTING,
  iosHealthDisplay,
  type IosDeviceStatus,
} from "@/features/ios-shortcuts/ios-health";
import { AutomationPreview, PermissionPreview, ShortcutTile } from "@/features/ios-shortcuts/previews";
import {
  automationSteps,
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
  loadIosDeviceCredentialId,
  loadIosSetupDone,
  loadPendingCheck,
  saveIosDeviceCredentialId,
  saveIosSetupDone,
  savePendingCheck,
  type PendingCheck,
} from "@/features/ios-shortcuts/store";
import { AccountPicker } from "@/features/pairing/AccountPicker";
import {
  getDeviceStatus,
  getPairingSessionStatus,
  getShortcutDeliveryStatus,
  listPairableAccounts,
  startPairingSession,
  type PairableAccount,
  type ShortcutDeliveryStatus,
} from "@/features/pairing/pairing";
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

type Step = IosGuideStep | "done";

// Automatic Tracking on iPhone (ADR 0019 §9) in three steps: add the
// shortcut, check it (which also connects this iPhone), turn it on.
export default function AutomaticTracking() {
  const [step, setStep] = useState<Step>("add");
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
  }, [restoreAttempt]);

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

  if (restoring || restoreError) return <Screen>
    <Text variant="heading">Automatic Tracking</Text>
    <Text accessibilityRole={restoreError ? "alert" : undefined}>{restoreError ? "Couldn't check your saved tracking setup. Please try again." : "Checking your saved setup…"}</Text>
    {restoreError ? <Button label="Try again" onPress={() => { setRestoreError(false); setRestoring(true); setRestoreAttempt((attempt) => attempt + 1); }} /> : null}
  </Screen>;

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
  return <AllSet credentialId={credentialId} onRestart={restart} onReview={() => setStep("turnOn")} />;
}

function StepFrame({ step, footer, children }: { step: IosGuideStep; footer: ReactNode; children: ReactNode }) {
  return (
    <Screen footer={footer}>
      {PREVIEW_ONLY ? <Badge variant="attention">Walkthrough only: this isn&apos;t an iPhone</Badge> : null}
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
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = config.combinedShortcutUrl;

  async function add() {
    const ok = await open(url);
    setFailed(!ok);
    if (ok) setOpened(true);
  }

  let footer: ReactNode;
  if (!url) {
    footer = (
      <Button label="Set up on the web" size="pinned" fullWidth onPress={() => void open(`${config.apiBaseUrl}/integrations/connections/pair`)} />
    );
  } else if (opened) {
    footer = (
      <>
        <Button label="Open Shortcuts again" variant="secondary" size="pinned" fullWidth onPress={() => void add()} />
        <Button label="I’ve added the shortcut" size="pinned" fullWidth onPress={onNext} />
      </>
    );
  } else {
    footer = (
      <>
        <Button label="I already have it" variant="secondary" size="pinned" fullWidth onPress={onNext} />
        <Button label="Add the shortcut" size="pinned" fullWidth onPress={() => void add()} />
      </>
    );
  }

  return (
    <StepFrame step="add" footer={footer}>
      <Text color="textSecondary">
        {hasBuiltInAutomation() ? "Delete any older OneLedger Capture first. " : ""}
        In Shortcuts, tap <Text variant="bodyStrong">Add Shortcut</Text>, then come back here.
      </Text>
      <ShortcutTile />
      {failed ? <Problem>Couldn’t open the shortcut. Check your internet and try again.</Problem> : null}
    </StepFrame>
  );
}

type Attempt =
  | { kind: "pairing"; pairing: PendingCheck; startedAt: number }
  | { kind: "testing"; credentialId: string; startedAt: number };

/** Why a check stopped, in words that say what to do next. */
const FAILURE_TEXT = {
  open: "Shortcuts didn’t open. Make sure the Shortcuts app is on this iPhone, then try again.",
  expired: "The check took too long and ran out. Try again.",
  rejected: "The check was turned away. Add the shortcut again to get the latest one.",
  cancelled: "The shortcut was stopped before it finished. Try again, and choose Allow if Shortcuts asks.",
  failed: "Shortcuts couldn’t run OneLedger Capture. Make sure it’s added, then try again and choose Allow if it asks.",
} as const;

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
  const [accounts, setAccounts] = useState<PairableAccount[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(() => pending ? { kind: "pairing", pairing: pending, startedAt: Date.now() } : null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  /** Why the running attempt cannot pass as it stands. */
  const [failure, setFailure] = useState<keyof typeof FAILURE_TEXT | null>(null);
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
        setAccountsError("Couldn’t load your accounts. Check your connection and try again.");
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
      setStartError("Open OneLedger on your iPhone to check the shortcut.");
      return;
    }
    setStarting(true);
    const started = await startPairingSession(account).catch(() => ({
      ok: false as const,
      message: "Couldn’t start the check. Check your internet and try again.",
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
          label={failed ? "Try again" : "Verify shortcut"}
          size="pinned"
          fullWidth
          loading={starting || checking}
          disabled={!selectedId && !testableId}
          onPress={() => void verify()}
        />
      }
    >
      <Text color="textSecondary">
        If Shortcuts asks, tap <Text variant="bodyStrong">Always Allow</Text> when you see it, otherwise{" "}
        <Text variant="bodyStrong">OK</Text> or <Text variant="bodyStrong">Allow</Text>.
      </Text>
      <PermissionPreview />
      {checking ? (
        <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">
          {attempt.kind === "pairing" ? "Connecting this iPhone…" : "Connected. Checking that messages get through…"}
        </Text>
      ) : pairedId && !attempt ? (
        <Text variant="label" color="textSecondary">This iPhone is connected. One last check that messages get through.</Text>
      ) : null}
      {accounts && accounts.length > 1 && !attempt ? (
        <Card style={{ gap: space[3] }}>
          <Text variant="label" color="textSecondary">Which account are these messages for?</Text>
          <AccountPicker accounts={accounts} selectedId={selectedId} onSelect={setSelectedId} />
        </Card>
      ) : null}
      {noAccount ? (
        <Problem>{accountsError ?? "Add your MTN MoMo account in OneLedger first, then come back here."}</Problem>
      ) : null}
      {startError ? <Problem>{startError}</Problem> : null}
      {failed ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="bodyStrong" accessibilityRole="alert">OneLedger couldn’t check the shortcut</Text>
          <Text variant="label" color="textSecondary">
            {failure ? FAILURE_TEXT[failure] : "OneLedger heard nothing from it. Make sure it’s added in Shortcuts, then try again."}
          </Text>
          <Button label="Add the shortcut again" variant="ghost" onPress={onAddAgain} />
        </Card>
      ) : null}
    </StepFrame>
  );
}

/** Bold only the exact controls a person needs to find in Apple’s screen. */
function Instruction({ value }: { value: string }) {
  return (
    <Text>
      {value.split(/(\*\*.*?\*\*)/g).map((part, i) =>
        part.startsWith("**") ? <Text key={i} variant="bodyStrong">{part.slice(2, -2)}</Text> : part,
      )}
    </Text>
  );
}

function ManualSteps() {
  return (
    <View style={{ gap: space[3] }}>
      {automationSteps(Number.parseInt(String(Platform.Version), 10) || 0).map((value, i) => (
        <View key={value} style={{ flexDirection: "row", gap: space[2] }}>
          <Text variant="bodyStrong" color="accent">{i + 1}.</Text>
          <View style={{ flex: 1 }}><Instruction value={value} /></View>
        </View>
      ))}
    </View>
  );
}

function TurnOnStep({ onDone }: { onDone: () => void }) {
  const bundled = hasBuiltInAutomation();
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showManual, setShowManual] = useState(false);

  async function openShortcuts() {
    // The built-in switch lives on the shortcut's own page; a hand-made
    // automation is made from the Shortcuts app.
    const ok = await open(bundled ? OPEN_CAPTURE_SHORTCUT_URL : SHORTCUTS_APP_URL);
    setFailed(!ok);
    if (ok) setOpened(true);
  }

  return (
    <StepFrame
      step="turnOn"
      footer={
        opened ? (
          <>
            <Button label={bundled ? "Open the shortcut again" : "Open Shortcuts again"} variant="secondary" size="pinned" fullWidth onPress={() => void openShortcuts()} />
            <Button label="I’ve turned it on" size="pinned" fullWidth onPress={onDone} />
          </>
        ) : (
          <>
            {/* A new automation arrives switched off: don't invite a skip. */}
            {bundled ? null : <Button label="It’s already on" variant="secondary" size="pinned" fullWidth onPress={onDone} />}
            <Button label={bundled ? "Open the shortcut" : "Open Shortcuts"} size="pinned" fullWidth onPress={() => void openShortcuts()} />
          </>
        )
      }
    >
      {bundled ? (
        <>
          <Text color="textSecondary">
            It starts <Text variant="bodyStrong">off</Text>. Open the shortcut, tap the arrow next to{" "}
            <Text variant="bodyStrong">where</Text>, and turn <Text variant="bodyStrong">Automation</Text> on. Keep{" "}
            <Text variant="bodyStrong">Confirm Before Run</Text> off.
          </Text>
          <AutomationPreview />
          <Button label={showManual ? "Hide steps" : "No automation there?"} variant="ghost" onPress={() => setShowManual((v) => !v)} />
          {showManual ? <ManualSteps /> : null}
        </>
      ) : (
        <>
          <ManualSteps />
          <AutomationPreview />
        </>
      )}
      {failed ? <Problem>Couldn’t open Shortcuts. Open it from your Home Screen.</Problem> : null}
    </StepFrame>
  );
}

function AllSet({
  credentialId,
  onRestart,
  onReview,
}: {
  credentialId: string | null;
  onRestart: () => void;
  onReview: () => void;
}) {
  const { colors } = useTheme();
  const [device, setDevice] = useState<IosDeviceStatus | null>(null);
  const [delivery, setDelivery] = useState<ShortcutDeliveryStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [showHelp, setShowHelp] = useState(false);
  const [statusError, setStatusError] = useState(false);
  const [checking, setChecking] = useState(!!credentialId);
  const [checkAttempt, setCheckAttempt] = useState(0);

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
  const rejected = delivery?.rejection && Date.parse(delivery.rejection.created_at) > Date.parse(delivery.captureAt ?? "1970-01-01");

  return (
    <Screen
      footer={
        <>
          {disconnected ? null : <Button label="Restart" variant="secondary" size="pinned" fullWidth onPress={onRestart} />}
          <Button label={disconnected ? "Set up again" : "Done"} size="pinned" fullWidth onPress={disconnected ? onRestart : () => router.back()} />
        </>
      }
    >
      <GuideAnchor id="recording-page">
        <View style={{ gap: space[3], paddingTop: space[6] }}>
          <Feather name={checking ? "clock" : disconnected || statusError || rejected ? "alert-circle" : "check-circle"} size={64} color={checking ? colors.textMuted : disconnected || statusError || rejected ? colors.attention : colors.moneyPositive} />
          <Text variant="title" accessibilityRole="header">{checking ? "Checking tracking status" : disconnected ? "Tracking is off" : rejected ? "Tracking needs attention" : statusError ? "Setup complete" : "You’re all set"}</Text>
          <Text color="textSecondary">
            {disconnected && health ? health.detail : "Setup is complete. A real mobile money message will confirm tracking."}
          </Text>
        </View>
      </GuideAnchor>
      {statusError ? <Card style={{ gap: space[3] }}>
        <Text accessibilityRole="alert">Couldn&apos;t check tracking status. Your saved setup is unchanged.</Text>
        <Button label="Check again" variant="secondary" onPress={() => setCheckAttempt((attempt) => attempt + 1)} />
      </Card> : null}
      {rejected ? <Card style={{ gap: space[3] }}>
        <Text accessibilityRole="alert">A recent message couldn&apos;t be added. Review the forwarding steps, then try a test.</Text>
        <Button label="Review forwarding steps" variant="secondary" onPress={onReview} />
      </Card> : null}
      {disconnected ? null : (
        <Card>
          <Text variant="label" color="textSecondary">
            {delivery?.captureAt
              ? `Last message received ${formatDateTime(delivery.captureAt)}.`
              : "Your next mobile money message will confirm it. Find it in Transactions."}
          </Text>
        </Card>
      )}
      <Button label={showHelp ? "Hide help" : "Not working?"} variant="ghost" onPress={() => setShowHelp((v) => !v)} />
      {showHelp ? (
        <Card style={{ gap: space[3] }}>
          {IOS_TROUBLESHOOTING.map((item) => (
            <View key={item.problem} style={{ gap: 2 }}>
              <Text variant="bodyStrong">{item.problem}</Text>
              <Text variant="label" color="textSecondary">{item.fix}</Text>
            </View>
          ))}
          <Button label="Review the last step" variant="secondary" fullWidth onPress={onReview} />
        </Card>
      ) : null}
    </Screen>
  );
}
