import Feather from "@expo/vector-icons/Feather";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AppState, Linking, Platform, View } from "react-native";

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Screen,
  StepWizard,
  Text,
  TextField,
} from "@/components/ds";
import {
  captureIsDemo,
  captureSupported,
  getCaptureHealth,
  openNotificationAccessSettings,
  pairDevice,
  sendCaptureTest,
  type CaptureHealth,
} from "@/features/capture/capture";
import { recordTrackingConsent } from "@/features/capture/consent";
import { healthDetail, healthDisplay } from "@/features/capture/health-display";
import { AccessConfirmPreview, AccessSwitchPreview } from "@/features/capture/previews";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { AccountPicker } from "@/features/pairing/AccountPicker";
import {
  CONNECT_STEPS,
  connectStepNumber,
  currentConnectStep,
  type ConnectStep,
} from "@/features/pairing/connect-steps";
import { marked } from "@/features/pairing/marked";
import {
  connectThisPhone,
  listPairableAccounts,
  type PairableAccount,
} from "@/features/pairing/pairing";
import { useTrackingExit } from "@/features/tracking/exit";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useMessages } from "@/i18n/messages";
import { getLocale } from "@/i18n/store";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// Automatic Tracking setup on Android. The step shown is derived from the
// capture engine's real state (see connect-steps.ts), so the flow resumes
// correctly after a trip to system settings or an app restart.
export default function Connect() {
  const m = useMessages();
  // A code from a deep link (oneledger://pair?c=...) or the web wizard.
  const { code } = useLocalSearchParams<{ code?: string }>();

  const [health, setHealth] = useState<CaptureHealth | null>(null);
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);
  const userId = useSessionUserId();
  // Agreement comes before anything is connected; which wording was agreed to, and when, is kept on the phone.
  const acceptDisclosure = useCallback(() => {
    void recordTrackingConsent(userId, getLocale());
    setDisclosureAccepted(true);
  }, [userId]);

  const refresh = useCallback(async () => {
    setHealth(await getCaptureHealth());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  // Coming back from system settings is the moment access may have changed.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  if (!captureSupported) {
    return (
      <Screen edges={["top", "left", "right", "bottom"]}>
        <Header />
        <EmptyState
          variant="setup"
          title={Platform.OS === "ios" ? m.connect.connectPhone.iphoneTitle : m.connect.capture.notOnDevice}
          description={
            Platform.OS === "ios"
              ? m.connect.connectPhone.iphoneDescription
              : m.connect.connectPhone.otherDescription
          }
          action={
            Platform.OS === "ios" ? (
              <Button label={m.connect.connectPhone.setUpIphone} onPress={() => router.replace("/shortcuts")} />
            ) : undefined
          }
        />
      </Screen>
    );
  }
  if (!health) {
    return (
      <Screen edges={["top", "left", "right", "bottom"]}>
        <Header />
      </Screen>
    );
  }

  const step = currentConnectStep(health, { disclosureAccepted });

  if (step === "disclosure") return <Disclosure onAccept={acceptDisclosure} />;
  if (step === "connect") {
    return (
      <ConnectPhone
        initialCode={code}
        reconnecting={health.state === "reauthentication_required"}
        onConnected={refresh}
      />
    );
  }
  if (step === "allow_access") return <AllowAccess onCheck={refresh} />;
  return <Done health={health} />;
}

function Header() {
  const m = useMessages();
  const leave = useTrackingExit();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <Text variant="label" color="textMuted">
        {m.connect.tracking.title}
      </Text>
      <Button label={m.common.close} variant="ghost" onPress={leave} />
    </View>
  );
}

function DemoBadge() {
  const m = useMessages();
  return captureIsDemo ? (
    <Badge variant="attention">{m.connect.connectPhone.demo}</Badge>
  ) : null;
}

/** One numbered step: plain title, little text, actions pinned underneath. */
function StepFrame({
  step,
  footer,
  children,
}: {
  step: ConnectStep;
  footer: ReactNode;
  children: ReactNode;
}) {
  const number = connectStepNumber(step);
  return (
    <Screen edges={["top", "left", "right", "bottom"]} footer={footer}>
      <Header />
      <DemoBadge />
      <GuideAnchor id="recording-page">
        <StepWizard current={number} total={CONNECT_STEPS.length} title={CONNECT_STEPS[number - 1].title} />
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

/**
 * Shown BEFORE anything is enabled (Play "prominent disclosure"): what is
 * read, what leaves the phone, and what does not.
 */
function Disclosure({ onAccept }: { onAccept: () => void }) {
  const m = useMessages();
  const words = m.connect.connectPhone;
  const leave = useTrackingExit();
  return (
    <StepFrame
      step="disclosure"
      footer={
        <>
          <Button label={words.agree} fullWidth onPress={onAccept} />
          <Button label={words.notNow} variant="ghost" fullWidth onPress={leave} />
        </>
      }
    >
      <Text color="textSecondary">{words.intro}</Text>
      <Card style={{ gap: space[3] }}>
        <Point title={words.readsTitle} body={words.readsBody} />
        <Point title={words.sentTitle} body={words.sentBody} />
        <Point title={words.staysTitle} body={words.staysBody} />
        <Text variant="label" color="textMuted">
          {words.turnOff}
        </Text>
      </Card>
    </StepFrame>
  );
}

function Point({ title, body }: { title: string; body: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="bodyStrong">{title}</Text>
      <Text variant="label" color="textSecondary">
        {body}
      </Text>
    </View>
  );
}

function ConnectPhone({
  initialCode,
  reconnecting,
  onConnected,
}: {
  initialCode?: string;
  reconnecting: boolean;
  onConnected: () => void;
}) {
  const m = useMessages();
  const words = m.connect.connectPhone;
  const [accounts, setAccounts] = useState<PairableAccount[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(!!initialCode);
  const [codeInput, setCodeInput] = useState(initialCode ?? "");

  const load = useCallback(async () => {
    const result = await listPairableAccounts();
    if (!result.ok) {
      setLoadError(result.message);
      // A failed re-read keeps the accounts already shown.
      setAccounts((current) => current ?? []);
      return;
    }
    setLoadError(null);
    setAccounts(result.accounts);
    setSelectedId((current) =>
      result.accounts.some((a) => a.id === current) ? current : (result.accounts[0]?.id ?? null),
    );
  }, []);
  // Read again on every return: the account may have just been added, here or on the web.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    return () => subscription.remove();
  }, [load]);

  async function connect() {
    const account = accounts?.find((a) => a.id === selectedId);
    if (!account || busy) return;
    setBusy(true);
    setError(null);
    const result = await connectThisPhone(account);
    setBusy(false);
    if (!result.ok) setError(result.message);
    else onConnected();
  }

  async function connectWithCode() {
    if (busy) return;
    if (!codeInput.trim()) {
      setError(words.enterCode);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await pairDevice(codeInput.trim());
    setBusy(false);
    if (!result.ok) setError(result.message);
    else onConnected();
  }

  const noAccount = accounts !== null && accounts.length === 0;

  let primary: ReactNode;
  if (showCode) {
    primary = (
      <Button label={words.withCode} fullWidth loading={busy} onPress={connectWithCode} />
    );
  } else if (noAccount) {
    primary = loadError ? (
      <Button label={m.common.tryAgain} fullWidth onPress={() => void load()} />
    ) : (
      <Button
        label={words.addWallet}
        fullWidth
        onPress={() => router.push({ pathname: "/accounts", params: { add: "1" } })}
      />
    );
  } else {
    primary = (
      <Button
        label={words.connectThis}
        fullWidth
        loading={busy}
        disabled={!selectedId}
        onPress={connect}
      />
    );
  }

  return (
    <StepFrame
      step="connect"
      footer={
        <>
          {primary}
          <Button
            label={showCode ? words.useAccount : words.haveCode}
            variant="ghost"
            fullWidth
            disabled={busy}
            onPress={() => {
              setError(null);
              setShowCode((shown) => !shown);
            }}
          />
        </>
      }
    >
      {reconnecting ? (
        <Problem>{words.wasDisconnected}</Problem>
      ) : null}

      {showCode ? (
        <TextField
          label={words.codeLabel}
          value={codeInput}
          onChangeText={setCodeInput}
          onSubmitEditing={connectWithCode}
          autoCapitalize="none"
          autoCorrect={false}
          help={words.codeHelp}
        />
      ) : accounts === null ? null : noAccount ? (
        <EmptyState
          variant="setup"
          title={loadError ?? words.noAccount}
          description={
            loadError ? undefined : words.addFirst
          }
        />
      ) : accounts.length > 1 ? (
        <Card style={{ gap: space[3] }}>
          <Text variant="label" color="textSecondary">
            {m.connect.account.whichAccount}
          </Text>
          <AccountPicker accounts={accounts} selectedId={selectedId} onSelect={setSelectedId} />
        </Card>
      ) : (
        <Text color="textSecondary">
          {marked(words.addedTo(accounts[0].name))}
        </Text>
      )}

      {error ? <Problem>{error}</Problem> : null}
    </StepFrame>
  );
}

function AllowAccess({ onCheck }: { onCheck: () => void }) {
  const m = useMessages();
  const words = m.connect.connectPhone;
  const [showHelp, setShowHelp] = useState(false);
  return (
    <StepFrame
      step="allow_access"
      footer={
        <Button
          label={words.openNotificationSettings}
          fullWidth
          onPress={() => {
            openNotificationAccessSettings();
            // The web demo flips the switch immediately; real phones refresh
            // when the app returns to the foreground.
            if (captureIsDemo) onCheck();
          }}
        />
      }
    >
      <Text color="textSecondary">
        {marked(words.switchOn)}
      </Text>
      <AccessSwitchPreview />
      <AccessConfirmPreview />
      <Text variant="label" color="textMuted">
        {words.readsNotifications}
      </Text>

      <Button
        label={showHelp ? words.hideHelp : words.greyedOut}
        variant="ghost"
        fullWidth
        onPress={() => setShowHelp((shown) => !shown)}
      />
      {showHelp ? (
        <Card style={{ gap: space[3] }}>
          <Text variant="label" color="textSecondary">
            {words.restricted}
          </Text>
          {words.restrictedSteps.map((text, i) => <Numbered key={i} n={i + 1} text={text} />)}
          <Button
            label={words.openAppSettings}
            variant="secondary"
            fullWidth
            onPress={() => Linking.openSettings()}
          />
        </Card>
      ) : null}
    </StepFrame>
  );
}

/**
 * Paired with access granted. Only a healthy engine says "all set"; trouble
 * delivering shows what the engine reports instead.
 */
function Done({ health }: { health: CaptureHealth }) {
  const { colors } = useTheme();
  const m = useMessages();
  const words = m.connect.connectPhone;
  const leave = useTrackingExit();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showBattery, setShowBattery] = useState(false);
  const healthy = health.state === "active";

  async function test() {
    setBusy(true);
    const result = await sendCaptureTest();
    setBusy(false);
    setNotice(
      result === "ok"
        ? m.connect.capture.test.ok
        : words.testFailed,
    );
  }

  return (
    <Screen
      edges={["top", "left", "right", "bottom"]}
      footer={
        <>
          <Button label={m.common.done} fullWidth onPress={leave} />
          <Button label={m.connect.capture.sendTest} variant="ghost" fullWidth loading={busy} onPress={test} />
        </>
      }
    >
      <Header />
      <DemoBadge />
      <GuideAnchor id="recording-page">
        <View style={{ gap: space[3], paddingTop: space[6] }}>
          <Feather
            name={healthy ? "check-circle" : "alert-circle"}
            size={64}
            color={healthy ? colors.moneyPositive : colors.attention}
          />
          <Text variant="title" accessibilityRole="header">
            {healthy ? words.allSet : healthDisplay(health.state).label}
          </Text>
          <Text color="textSecondary">
            {healthy
              ? words.allSetDetail
              : healthDetail(health.detail)}
          </Text>
        </View>
      </GuideAnchor>
      {notice ? (
        <Text variant="label" color="textSecondary" accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}

      <Card style={{ gap: space[3] }}>
        <Text variant="bodyStrong">{words.keepRunning}</Text>
        <Text variant="label" color="textSecondary">
          {words.battery}
        </Text>
        <Button
          label={showBattery ? words.hideSteps : words.showMe}
          variant="secondary"
          fullWidth
          onPress={() => setShowBattery((shown) => !shown)}
        />
        {showBattery ? (
          <>
            {words.batterySteps.map((text, i) => <Numbered key={i} n={i + 1} text={text} />)}
            <Text variant="label" color="textMuted">
              {words.autoStart}
            </Text>
            {Platform.OS !== "web" ? (
              <Button
                label={words.openAppSettings}
                variant="secondary"
                fullWidth
                onPress={() => Linking.openSettings()}
              />
            ) : null}
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

function Numbered({ n, text }: { n: number; text: string }) {
  return (
    <View style={{ flexDirection: "row", gap: space[2] }}>
      <Text variant="bodyStrong" color="accent">
        {n}.
      </Text>
      <Text variant="label" color="textSecondary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}
