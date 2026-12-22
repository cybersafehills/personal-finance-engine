import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { Scene } from "@/features/quick-action-guides/scenes";
import type { Messages } from "@/i18n/messages";
import { PHONE_ART as c } from "@/theme/tokens";

import { AppPage, Arrive, Banner, Bar, BigButton, Checklist, Disc, Ring, Switch, T, Tile } from "./art";

type Phone = Messages["tutorials"]["recording"]["phone"];

function Locked({ children }: { children: ReactNode }) {
  return (
    <View style={styles.locked}>
      <T size={50} weight="semibold" color={c.paper} style={styles.clock}>9:41</T>
      {children}
    </View>
  );
}

const Row = ({ width }: { width: number }) => <Tile><Disc icon="user" /><View style={{ flex: 1, gap: 5 }}><Bar width={width} /><Bar width={width * 0.6} height={5} /></View><Bar width={34} /></Tile>;
const NewRow = ({ w }: { w: Phone }) => <Tile hot><Disc icon="user" color={c.lime} ink={c.ink} /><View style={{ flex: 1 }}><T size={11} weight="semibold">{w.person}</T><T size={9} color={c.muted}>{w.now}</T></View><T size={11} weight="semibold">{w.amount}</T></Tile>;

function Transactions({ w }: { w: Phone }) {
  return <AppPage><T size={17} weight="semibold">{w.transactions}</T><Arrive><NewRow w={w} /></Arrive><Row width={62} /><Row width={48} /><Row width={70} /></AppPage>;
}

/** Home, simplified. The ring sits where it does in the app: right of the picture. */
function Home({ w, ring }: { w: Phone; ring: boolean }) {
  return (
    <AppPage>
      <View style={styles.header}><Disc icon="user" size={32} color={c.line} />{ring ? <Ring size={32} /> : null}</View>
      <View style={styles.balance}><T size={10} color={c.ring}>{w.balance}</T><Bar width={92} height={12} color={c.lime} /></View>
      <T size={13} weight="semibold">{w.recent}</T>
      {ring ? <><Row width={62} /><Row width={48} /></> : <><Arrive><NewRow w={w} /></Arrive><Row width={62} /></>}
    </AppPage>
  );
}

/**
 * One picture per step of the Automatic Tracking tutorial, in the order of RECORDING_STEPS. The
 * three setup steps take their names from the setup screens, so a change there shows here too.
 */
export function recordingScenes(m: Messages, ios: boolean): Scene[] {
  const w = m.tutorials.recording.phone;
  const android = m.connect.connectPhone;
  const names = ios ? [m.connect.iphone.steps.add, m.connect.iphone.steps.check, m.connect.iphone.steps.turnOn] : [android.steps.disclosure, android.steps.connect, android.steps.allow_access];
  const buttons = ios ? [m.connect.iphone.addShortcut, m.connect.iphone.verify] : [android.agree, android.connectThis];
  const setup = (at: number, foot: ReactNode) => (
    <AppPage>
      <T size={15} weight="semibold" lines={2} style={{ marginBottom: 4 }}>{m.connect.tracking.title}</T>
      <Checklist steps={names} at={at} />
      <View style={styles.foot}>{foot}</View>
    </AppPage>
  );
  // Off to the side, so the finger that stays there never covers the words.
  const button = { kind: "tap" as const, x: 206, y: 416 };
  return [
    { id: "message", draw: () => <Locked><Arrive from="above"><Banner title={w.sender} body={w.message} when={w.now} /></Arrive></Locked> },
    { id: "added", draw: () => <Transactions w={w} /> },
    { id: "circle", draw: () => <Home w={w} ring />, touch: { kind: "tap", x: 83, y: 70 } },
    { id: "first", draw: () => setup(0, <BigButton label={buttons[0]} />), touch: button },
    { id: "second", draw: () => setup(1, <BigButton label={buttons[1]} />), touch: button },
    { id: "third", draw: () => setup(2, <View style={{ alignItems: "center" }}><Switch /></View>), touch: { kind: "tap", x: 119, y: 407 } },
    { id: "proof", draw: () => <Home w={w} ring={false} /> },
  ];
}

const styles = StyleSheet.create({
  locked: { ...StyleSheet.absoluteFill, backgroundColor: c.wallMiddle, paddingTop: 54, paddingHorizontal: 10, gap: 22 },
  clock: { textAlign: "center" },
  header: { flexDirection: "row", gap: 8, height: 34, alignItems: "center" },
  balance: { height: 76, borderRadius: 16, padding: 12, justifyContent: "space-between", backgroundColor: c.wallMiddle },
  foot: { position: "absolute", left: 12, right: 12, bottom: 30 },
});
