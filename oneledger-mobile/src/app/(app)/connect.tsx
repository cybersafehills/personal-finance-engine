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
import { healthDisplay } from "@/features/capture/health-display";
import { AccessConfirmPreview, AccessSwitchPreview } from "@/features/capture/previews";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { AccountPicker } from "@/features/pairing/AccountPicker";
import {
  CONNECT_STEPS,
  connectStepNumber,
  currentConnectStep,
  type ConnectStep,
} from "@/features/pairing/connect-steps";
import {
  connectThisPhone,
  listPairableAccounts,
  type PairableAccount,
} from "@/features/pairing/pairing";
import { config } from "@/lib/config";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// Automatic Tracking setup on Android. The step shown is derived from the
// capture engine's real state (see connect-steps.ts), so the flow resumes
// correctly after a trip to system settings or an app restart.
export default function Connect() {
  // A code from a deep link (oneledger://pair?c=...) or the web wizard.
  const { code } = useLocalSearchParams<{ code?: string }>();

  const [health, setHealth] = useState<CaptureHealth | null>(null);
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);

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
          title={Platform.OS === "ios" ? "iPhone uses a Shortcut" : "Not available on this device"}
          description={
            Platform.OS === "ios"
              ? "iPhones don't let apps read notifications, so OneLedger records MoMo messages with an Apple Shortcut instead."
              : "Automatic Tracking works on Android phones and, with a Shortcut, on iPhone."
          }
          action={
            Platform.OS === "ios" ? (
              <Button label="Set up on iPhone" onPress={() => router.replace("/shortcuts")} />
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

  if (step === "disclosure") return <Disclosure onAccept={() => setDisclosureAccepted(true)} />;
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
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <Text variant="label" color="textMuted">
        Automatic Tracking
      </Text>
      <Button label="Close" variant="ghost" onPress={() => router.back()} />
    </View>
  );
}

function DemoBadge() {
  return captureIsDemo ? (
    <Badge variant="attention">Preview demo: nothing is really connected</Badge>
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
  return (
    <StepFrame
      step="disclosure"
      footer={
        <>
          <Button label="I agree, continue" fullWidth onPress={onAccept} />
          <Button label="Not now" variant="ghost" fullWidth onPress={() => router.back()} />
        </>
      }
    >
      <Text color="textSecondary">So your MTN MoMo transactions add themselves.</Text>
      <Card style={{ gap: space[3] }}>
        <Point
          title="What it reads"
          body="The notifications that appear on this phone, to find MoMo transaction messages."
        />
        <Point
          title="What is sent to OneLedger"
          body="Only messages it recognises as MoMo transactions: the message text and the time it arrived. They are added to your account."
        />
        <Point
          title="What stays on your phone"
          body="Everything else. Other notifications are ignored straight away: not saved, not sent. OneLedger does not read your SMS inbox."
        />
        <Text variant="label" color="textMuted">
          You can turn this off at any time in your phone&apos;s settings or here in the app.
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
  const [accounts, setAccounts] = useState<PairableAccount[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(!!initialCode);
  const [codeInput, setCodeInput] = useState(initialCode ?? "");

  useEffect(() => {
    let active = true;
    listPairableAccounts().then((result) => {
      if (!active) return;
      if (!result.ok) {
        setLoadError(result.message);
        setAccounts([]);
        return;
      }
      setAccounts(result.accounts);
      setSelectedId(result.accounts[0]?.id ?? null);
    });
    return () => {
      active = false;
    };
  }, []);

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
      setError("Enter the code shown in OneLedger on the web.");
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
  const canAddOnWeb = noAccount && !loadError && !!config.apiBaseUrl;

  let primary: ReactNode;
  if (showCode) {
    primary = (
      <Button label="Connect with this code" fullWidth loading={busy} onPress={connectWithCode} />
    );
  } else if (canAddOnWeb) {
    primary = (
      <Button
        label="Open OneLedger on the web"
        fullWidth
        onPress={() => Linking.openURL(`${config.apiBaseUrl}/settings/accounts`)}
      />
    );
  } else {
    primary = (
      <Button
        label="Connect this phone"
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
            label={showCode ? "Use my account instead" : "I have a code from the web"}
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
        <Problem>This phone was disconnected from OneLedger. Connect it again.</Problem>
      ) : null}

      {showCode ? (
        <TextField
          label="Code from OneLedger on the web"
          value={codeInput}
          onChangeText={setCodeInput}
          onSubmitEditing={connectWithCode}
          autoCapitalize="none"
          autoCorrect={false}
          help="Starts with olp_. You can also paste the whole link."
        />
      ) : accounts === null ? null : noAccount ? (
        <EmptyState
          variant="setup"
          title={loadError ?? "No MTN MoMo account yet"}
          description={
            loadError ? undefined : "Add it in OneLedger on the web, then come back here."
          }
        />
      ) : accounts.length > 1 ? (
        <Card style={{ gap: space[3] }}>
          <Text variant="label" color="textSecondary">
            Which account are these messages for?
          </Text>
          <AccountPicker accounts={accounts} selectedId={selectedId} onSelect={setSelectedId} />
        </Card>
      ) : (
        <Text color="textSecondary">
          New messages will be added to <Text variant="bodyStrong">{accounts[0].name}</Text>.
        </Text>
      )}

      {error ? <Problem>{error}</Problem> : null}
    </StepFrame>
  );
}

function AllowAccess({ onCheck }: { onCheck: () => void }) {
  const [showHelp, setShowHelp] = useState(false);
  return (
    <StepFrame
      step="allow_access"
      footer={
        <Button
          label="Open notification settings"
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
        Switch on <Text variant="bodyStrong">OneLedger</Text>, tap <Text variant="bodyStrong">Allow</Text>, then come
        back here.
      </Text>
      <AccessSwitchPreview />
      <AccessConfirmPreview />
      <Text variant="label" color="textMuted">
        OneLedger reads this phone&apos;s notifications to find MoMo messages. Only those are sent.
      </Text>

      <Button
        label={showHelp ? "Hide help" : "The switch is greyed out"}
        variant="ghost"
        fullWidth
        onPress={() => setShowHelp((shown) => !shown)}
      />
      {showHelp ? (
        <Card style={{ gap: space[3] }}>
          <Text variant="label" color="textSecondary">
            Newer Android versions block this switch for apps not installed from the Play Store.
          </Text>
          <Numbered n={1} text="Open the app's settings page with the button below." />
          <Numbered n={2} text="Tap the three dots in the top-right corner." />
          <Numbered n={3} text="Tap Allow restricted settings and confirm." />
          <Numbered n={4} text="Come back here and open notification settings again." />
          <Button
            label="Open app settings"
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
        ? "Test sent. OneLedger received it."
        : "The test didn't get through. Check your connection and try again.",
    );
  }

  return (
    <Screen
      edges={["top", "left", "right", "bottom"]}
      footer={
        <>
          <Button label="Done" fullWidth onPress={() => router.back()} />
          <Button label="Send a test" variant="ghost" fullWidth loading={busy} onPress={test} />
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
            {healthy ? "You’re all set" : healthDisplay(health.state).label}
          </Text>
          <Text color="textSecondary">
            {healthy
              ? "New MoMo transactions will now be added to OneLedger automatically."
              : health.detail}
          </Text>
        </View>
      </GuideAnchor>
      {notice ? (
        <Text variant="label" color="textSecondary" accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}

      <Card style={{ gap: space[3] }}>
        <Text variant="bodyStrong">Keep it running</Text>
        <Text variant="label" color="textSecondary">
          Some phones stop apps to save battery, and messages get missed.
        </Text>
        <Button
          label={showBattery ? "Hide steps" : "Show me how"}
          variant="secondary"
          fullWidth
          onPress={() => setShowBattery((shown) => !shown)}
        />
        {showBattery ? (
          <>
            <Numbered n={1} text="Open the app's settings page." />
            <Numbered n={2} text="Tap Battery (or App battery usage)." />
            <Numbered n={3} text="Choose Unrestricted (or No restrictions)." />
            <Text variant="label" color="textMuted">
              On Tecno, Infinix, itel, Xiaomi and similar phones, also turn on Auto-start (or
              Auto-launch) for OneLedger if you see it.
            </Text>
            {Platform.OS !== "web" ? (
              <Button
                label="Open app settings"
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
