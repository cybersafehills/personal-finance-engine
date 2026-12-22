import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, type ReactNode } from "react";
import { Image, StyleSheet, Text as RNText, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import type { QuickActionWords } from "@/i18n/areas/quickActions";
import { PHONE_ART as c } from "@/theme/tokens";
import { fonts } from "@/theme/typography";
// The same outlines iOS draws in the widgets, controls and icon menu, so the guides cannot drift.
import OUTLINES from "../../../plugins/icons/outlines.json";

/** The drawn iPhone's screen, in points. Everything below is placed on this grid. */
export const SCREEN = { width: 216, height: 452 } as const;

type Words = QuickActionWords;
export type ActionKey = keyof Words["actions"];
type FeatherName = ComponentProps<typeof Feather>["name"];

/** Text in the drawing keeps its size: it is a picture, and the step beside it is real text. */
function T({ size = 10, weight = "medium", color = c.ink, lines = 1, style, children }: { size?: number; weight?: keyof typeof fonts; color?: string; lines?: number; style?: StyleProp<TextStyle>; children: ReactNode }) {
  return (
    <RNText allowFontScaling={false} numberOfLines={lines} style={[{ fontFamily: fonts[weight], fontSize: size, lineHeight: Math.round(size * 1.25), color }, style]}>
      {children}
    </RNText>
  );
}

export function ActionIcon({ name, size, color }: { name: ActionKey; size: number; color: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={OUTLINES[name]} fill={color} /></Svg>;
}

const APP_ICON = require("../../../assets/branding/ios-app-icon-1024.png");
const AppIcon = ({ size }: { size: number }) => <Image source={APP_ICON} style={{ width: size, height: size, borderRadius: size * 0.24 }} />;
const OtherIcon = ({ size, color }: { size: number; color: string }) => <View style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: color }} />;

function StatusBar({ color = c.paper }: { color?: string }) {
  return (
    <View style={styles.status}>
      <T weight="semibold" color={color}>9:41</T>
      <Feather name="wifi" size={11} color={color} />
    </View>
  );
}

function Wallpaper({ children }: { children?: ReactNode }) {
  return (
    <View style={styles.fill}>
      <Svg width={SCREEN.width} height={SCREEN.height} style={styles.behind}>
        <Defs>
          <LinearGradient id="wall" x1="0.7" y1="0" x2="0.3" y2="1">
            <Stop offset="0" stopColor={c.wallTop} /><Stop offset="0.5" stopColor={c.wallMiddle} /><Stop offset="1" stopColor={c.wallBottom} />
          </LinearGradient>
        </Defs>
        <Rect width={SCREEN.width} height={SCREEN.height} fill="url(#wall)" />
        <Circle cx={36} cy={470} r={168} fill={c.lime} opacity={0.26} />
      </Svg>
      {children}
    </View>
  );
}

const ICON = 38;
/** Column and row on the Home Screen grid. */
const cell = (index: number, top: number) => ({ position: "absolute" as const, left: 15 + (index % 4) * 49, top: top + Math.floor(index / 4) * 49 });

function Icons({ count, top, own }: { count: number; top: number; own?: number }) {
  return <>{Array.from({ length: count }, (_, i) => (
    <View key={i} style={cell(i, top)}>{i === own ? <AppIcon size={ICON} /> : <OtherIcon size={ICON} color={c.apps[i % c.apps.length]} />}</View>
  ))}</>;
}

/** iOS 27 names Edit and Done with these two icons; earlier versions used words or a plus. */
const EditBar = () => (
  <>
    <View style={[styles.editKey, { left: 14 }]}><MaterialCommunityIcons name="brush" size={13} color={c.paper} /></View>
    <View style={[styles.editKey, { right: 14 }]}><Feather name="check" size={14} color={c.paper} /></View>
  </>
);

function Home({ widget, editing = false, children }: { widget?: ReactNode; editing?: boolean; children?: ReactNode }) {
  return (
    <Wallpaper>
      {editing ? <EditBar /> : <StatusBar />}
      {widget ? (
        <>
          <View style={{ position: "absolute", left: 15, top: 42 }}>{widget}</View>
          {[0, 1, 2, 3].map((i) => <View key={i} style={{ position: "absolute", left: 113 + (i % 2) * 49, top: 42 + Math.floor(i / 2) * 49 }}>{i === 3 ? <AppIcon size={ICON} /> : <OtherIcon size={ICON} color={c.apps[i + 4]} />}</View>)}
          <Icons count={8} top={146} />
        </>
      ) : <Icons count={12} top={42} own={9} />}
      <View style={styles.dock}>{[0, 3, 5, 8].map((i) => <OtherIcon key={i} size={ICON} color={c.apps[i]} />)}</View>
      {children}
    </Wallpaper>
  );
}

/** The real small widget: two buttons on a diagonal, with rings in the free corners. */
function SmallWidget({ w, second = "ussd", size = 87 }: { w: Words; second?: "ussd" | "scan"; size?: number }) {
  const disc = size * 0.41;
  const pad = size * 0.075;
  return (
    <View style={[styles.widget, { width: size, height: size, borderRadius: size * 0.22 }]}>
      <Svg width={size} height={size} style={styles.behind}>
        <Circle cx={size} cy={0} r={size * 0.33} stroke={c.ring} strokeWidth={size * 0.11} fill="none" />
        <Circle cx={0} cy={size} r={size * 0.33} stroke={c.ring} strokeWidth={size * 0.11} fill="none" />
      </Svg>
      <View style={[styles.half, { top: pad, left: pad, right: 3 }]}>
        <View style={[styles.disc, { width: disc, height: disc, backgroundColor: c.lime }]}><ActionIcon name="send" size={disc * 0.56} color={c.ink} /></View>
        <T size={size * 0.107} weight="semibold" style={{ flexShrink: 1 }}>{w.short.send}</T>
      </View>
      <View style={[styles.half, { bottom: pad, right: pad, left: 3, justifyContent: "flex-end" }]}>
        <T size={size * 0.107} weight="semibold" style={{ flexShrink: 1 }}>{w.short[second]}</T>
        <View style={[styles.disc, { width: disc, height: disc, backgroundColor: c.ink }]}><ActionIcon name={second} size={disc * 0.56} color={c.lime} /></View>
      </View>
    </View>
  );
}

/** The Left to spend widget (plugins/ios-budget-widget.cjs), with sample amounts. */
function BudgetWidget({ w, size = 87 }: { w: Words; size?: number }) {
  return (
    <View style={[styles.widget, { width: size, height: size, borderRadius: size * 0.22, padding: size * 0.1, justifyContent: "space-between" }]}>
      <View>
        <T size={size * 0.095} color={c.muted}>{w.budget.title}</T>
        <T size={size * 0.17} weight="semibold">{w.phone.amount84}</T>
        <T size={size * 0.085} color={c.muted}>{w.phone.ofTotal}</T>
      </View>
      <View style={{ gap: size * 0.04 }}>
        <View style={{ height: size * 0.055, borderRadius: size, backgroundColor: c.line }}><View style={{ width: "34%", height: "100%", borderRadius: size, backgroundColor: c.olive }} /></View>
        <T size={size * 0.085} color={c.muted}>{w.phone.daysToGo}</T>
      </View>
    </View>
  );
}

const Torch = () => <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M8 3h8v4l-2 3v11h-4V10L8 7zM8 7h8" stroke={c.paper} strokeWidth={2} strokeLinejoin="round" fill="none" /></Svg>;
const Dim = () => <View style={[styles.fill, { backgroundColor: c.shade }]} />;

function Menu({ rows, style }: { rows: { label: string; action?: ActionKey; icon?: FeatherName; hot?: boolean }[]; style: ViewStyle }) {
  return (
    <View style={[styles.menu, style]}>
      {rows.map((row, i) => (
        <View key={row.label} style={[styles.menuRow, i < rows.length - 1 && styles.line, row.hot && styles.hot]}>
          {row.action ? <ActionIcon name={row.action} size={13} color={c.ink} /> : row.icon ? <Feather name={row.icon} size={12} color={c.ink} /> : null}
          <T size={10.5}>{row.label}</T>
        </View>
      ))}
    </View>
  );
}

function Pill({ label, hot = false, style }: { label: string; hot?: boolean; style: ViewStyle }) {
  return <View style={[styles.pill, hot && styles.hot, style]}><T weight="semibold">{label}</T></View>;
}

function Sheet({ title, top = 62, children }: { title: string; top?: number; children: ReactNode }) {
  return <View style={[styles.sheet, { top }]}><T size={13} weight="semibold" style={{ marginBottom: 9 }}>{title}</T>{children}</View>;
}

const Search = () => <View style={styles.search}><Feather name="search" size={10} color={c.muted} /><T size={10.5}>OneLedger</T></View>;

function Row({ label, value, left, hot = false }: { label: string; value?: string; left?: ReactNode; hot?: boolean }) {
  return <View style={[styles.row, hot && styles.hot]}>{left}<T size={10.5} style={{ flex: 1 }}>{label}</T>{value ? <T size={9} color={hot ? c.ink : c.muted}>{value}</T> : null}</View>;
}

const FOUR: ActionKey[] = ["send", "scan", "ussd", "expense"];
const ActionRows = ({ w, hot }: { w: Words; hot: ActionKey }) => <>{FOUR.map((key) => <Row key={key} label={w.actions[key]} hot={key === hot} left={<ActionIcon name={key} size={14} color={c.ink} />} />)}</>;

function LockScreen({ w, slot, left = "torch", children }: { w: Words; slot?: ReactNode; left?: "torch" | "send"; children?: ReactNode }) {
  return (
    <Wallpaper>
      <T size={11} color={c.paper} style={[styles.centred, { top: 42 }]}>{w.phone.date}</T>
      <T size={54} weight="semibold" color={c.paper} style={[styles.centred, { top: 54 }]}>9:41</T>
      {slot}
      <View style={[styles.corner, { left: 20 }]}>{left === "send" ? <ActionIcon name="send" size={18} color={c.paper} /> : <Torch />}</View>
      <View style={[styles.corner, { right: 20 }]}><Feather name="camera" size={16} color={c.paper} /></View>
      {children}
    </Wallpaper>
  );
}

function ControlCenter({ added, children }: { added?: ActionKey; children?: ReactNode }) {
  const round = (icon: FeatherName) => <View style={styles.control}><Feather name={icon} size={16} color={c.paper} /></View>;
  return (
    <View style={[styles.fill, { backgroundColor: c.controls }]}>
      <View style={styles.controls}>
        <View style={[styles.control, styles.controlBig]}><Feather name="wifi" size={18} color={c.paper} /><Feather name="bluetooth" size={18} color={c.paper} /></View>
        <View style={[styles.control, styles.controlBig]}><Feather name="music" size={18} color={c.paper} /></View>
        <View style={styles.control}><Torch /></View>{round("moon")}{round("sun")}
        {added ? <View style={[styles.control, styles.hot]}><ActionIcon name={added} size={19} color={c.ink} /></View> : round("camera")}
      </View>
      {children}
    </View>
  );
}

const Dark = ({ children }: { children: ReactNode }) => <View style={[styles.fill, { backgroundColor: c.ink }]}><StatusBar />{children}</View>;

/** A page inside OneLedger, simplified. */
function Page({ title, fields, button }: { title: string; fields: [string, string][]; button?: string }) {
  return (
    <View style={[styles.fill, styles.page]}>
      <StatusBar color={c.ink} />
      <T size={16} weight="semibold" lines={2} style={{ marginBottom: 12 }}>{title}</T>
      {fields.map(([label, value]) => <View key={label} style={styles.field}><T size={9} color={c.muted}>{label}</T><T size={11.5}>{value}</T></View>)}
      {button ? <View style={styles.go}><T size={12} weight="semibold" color={c.ink}>{button}</T></View> : null}
    </View>
  );
}

const SendPage = ({ w }: { w: Words }) => <Page title={w.actions.send} fields={[[w.phone.sendTo, w.phone.sendToHint], [w.phone.amount, "RWF"]]} button={w.phone.review} />;
const ExpensePage = ({ w }: { w: Words }) => <Page title={w.actions.expense} fields={[[w.phone.amount, "RWF 2,000"], [w.phone.category, w.phone.transport], [w.phone.wallet, w.phone.cash]]} button={w.phone.save} />;

function UssdPage({ w }: { w: Words }) {
  const rows: [string, ReactNode][] = [
    [w.actions.send, <ActionIcon key="i" name="send" size={15} color={c.olive} />],
    [w.phone.airtimeAndData, <ActionIcon key="i" name="airtime" size={15} color={c.olive} />],
    [w.phone.electricity, <Feather key="i" name="zap" size={14} color={c.olive} />],
    [w.phone.water, <Feather key="i" name="droplet" size={14} color={c.olive} />],
  ];
  return (
    <View style={[styles.fill, styles.page]}>
      <StatusBar color={c.ink} />
      <T size={16} weight="semibold" style={{ marginBottom: 12 }}>{w.actions.ussd}</T>
      {rows.map(([label, icon]) => <View key={label} style={[styles.field, styles.fieldRow]}>{icon}<T size={11}>{label}</T></View>)}
    </View>
  );
}

function ScanPage({ w }: { w: Words }) {
  return (
    <Dark>
      <T size={15} weight="semibold" color={c.paper} style={[styles.centred, { top: 42 }]}>{w.actions.scan}</T>
      <View style={styles.finder}><ActionIcon name="scan" size={72} color={c.lime} /></View>
      <T size={11} color={c.paper} style={[styles.centred, { top: 288 }]}>{w.phone.scanHint}</T>
    </Dark>
  );
}

const Siri = ({ words }: { words: string }) => <Home><View style={styles.siri}><T size={12.5} weight="semibold" lines={3} style={{ textAlign: "center" }}>{words}</T></View></Home>;

function LockWidget({ w }: { w: Words }) {
  return <View style={[styles.lockSlot, { backgroundColor: c.glass }]}><ActionIcon name="ussd" size={17} color={c.paper} /><T size={11} weight="semibold" color={c.paper}>{w.actions.ussd}</T></View>;
}

export type Touch = { kind: "tap" | "hold" | "down"; x: number; y: number };
export type Scene = {
  /** Tells one picture from the next, so only a real change fades in. */
  id: string;
  draw: (w: Words) => ReactNode;
  touch?: Touch;
  /** The Action Button on the phone's side is being pressed. */
  sideButton?: boolean;
};

const tap = (x: number, y: number): Touch => ({ kind: "tap", x, y });
const hold = (x: number, y: number): Touch => ({ kind: "hold", x, y });

const sendPage: Scene = { id: "send", draw: (w) => <SendPage w={w} /> };
const customise: Scene = {
  id: "customise",
  draw: (w) => <LockScreen w={w}><Pill label={w.phone.customize} style={{ alignSelf: "center", bottom: 34 }} /></LockScreen>,
  touch: tap(150, 432),
};

const addWidget: Scene = {
  id: "add-widget",
  draw: (w) => (
    <Home editing>
      <Menu style={{ left: 14, top: 38 }} rows={[{ label: w.phone.addWidget, icon: "plus-square", hot: true }, { label: w.phone.customize, icon: "sliders" }]} />
    </Home>
  ),
  touch: tap(124, 64),
};

/** iOS's widget gallery, open on OneLedger; `page` is the dot of the size being shown. */
function Gallery({ w, page = 0, children }: { w: Words; page?: number; children: ReactNode }) {
  return (
    <Wallpaper><StatusBar />
      <Sheet title="Widgets"><Search />
        <View style={{ alignItems: "center", gap: 12, paddingTop: 8 }}>
          {children}
          <View style={{ flexDirection: "row", gap: 5 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: i === page ? c.ink : c.line }} />)}</View>
        </View>
        <View style={[styles.wide, styles.hot, { marginTop: 14 }]}><T size={11} weight="semibold">{w.phone.placeWidget}</T></View>
      </Sheet>
    </Wallpaper>
  );
}

/** How to add Left to spend, on its own page (app/(app)/left-to-spend.tsx). */
export const BUDGET_SCENES: Scene[] = [
  { id: "home", draw: () => <Home />, touch: hold(108, 312) },
  addWidget,
  { id: "budget-gallery", draw: (w) => <Gallery w={w} page={3}><BudgetWidget w={w} size={122} /></Gallery>, touch: tap(178, 304) },
  { id: "budget-placed", draw: (w) => <Home editing widget={<BudgetWidget w={w} />} />, touch: tap(192, 34) },
  { id: "budget-widget", draw: (w) => <Home widget={<BudgetWidget w={w} />} /> },
];

/** One picture per step, in the same order as the words in i18n/areas/quickActions.ts. */
export const SCENES = {
  shortcuts: {
    icon: [
      { id: "home", draw: () => <Home />, touch: hold(83, 159) },
      {
        id: "icon-menu",
        draw: (w) => (
          <Home><Dim />
            <View style={[cell(9, 42)]}><AppIcon size={ICON} /></View>
            <Menu style={{ left: 28, top: 186 }} rows={FOUR.map((key) => ({ label: w.actions[key], action: key, hot: key === "scan" }))} />
          </Home>
        ),
        touch: tap(170, 238),
      },
      { id: "scan", draw: (w) => <ScanPage w={w} /> },
    ],
    button: [
      {
        id: "settings",
        draw: (w) => (
          <View style={[styles.fill, styles.settings]}><StatusBar color={c.ink} />
            <T size={17} weight="semibold" style={{ marginBottom: 12 }}>{w.phone.settings}</T>
            <Row left={<OtherIcon size={20} color={c.apps[0]} />} label="Wi-Fi" />
            <Row left={<OtherIcon size={20} color={c.apps[8]} />} label={w.phone.battery} />
            <Row hot left={<OtherIcon size={20} color={c.ink} />} label={w.phone.actionButton} />
            <Row left={<OtherIcon size={20} color={c.apps[4]} />} label={w.phone.focus} />
          </View>
        ),
        touch: tap(180, 156),
      },
      {
        id: "pick-shortcut",
        draw: (w) => (
          <Dark>
            <View style={[styles.centred, { top: 150, alignItems: "center", gap: 14 }]}>
              <View style={styles.sideKey}><Feather name="layers" size={22} color={c.paper} /></View>
              <T size={17} weight="semibold" color={c.paper}>{w.phone.shortcut}</T>
              <View style={[styles.wide, styles.hot]}><T size={11} weight="semibold">{w.phone.chooseShortcut}</T></View>
            </View>
          </Dark>
        ),
        touch: tap(190, 270),
      },
      { id: "pick-action", draw: (w) => <Dark><Sheet title="OneLedger"><ActionRows w={w} hot="send" /></Sheet></Dark>, touch: tap(182, 116) },
      { ...sendPage, sideButton: true },
    ],
    siri: [
      { id: "siri", draw: (w) => <Siri words={w.phone.listening} /> },
      { id: "siri-ask", draw: (w) => <Siri words={w.phone.siriPhrase} /> },
      { id: "expense", draw: (w) => <ExpensePage w={w} /> },
    ],
  },
  screens: {
    home: [
      { id: "home", draw: () => <Home />, touch: hold(108, 312) },
      addWidget,
      { id: "gallery", draw: (w) => <Gallery w={w}><SmallWidget w={w} size={122} /></Gallery>, touch: tap(178, 304) },
      { id: "placed", draw: (w) => <Home editing widget={<SmallWidget w={w} />} />, touch: tap(192, 34) },
      { id: "widget", draw: (w) => <Home widget={<SmallWidget w={w} />} />, touch: tap(42, 82) },
      sendPage,
    ],
    edit: [
      {
        id: "widget-menu",
        draw: (w) => (
          <Home><Dim />
            <View style={{ position: "absolute", left: 15, top: 42 }}><SmallWidget w={w} /></View>
            <Menu style={{ left: 15, top: 138 }} rows={[{ label: w.phone.editHome, icon: "smartphone" }, { label: w.phone.editWidget, icon: "info", hot: true }]} />
          </Home>
        ),
        touch: tap(146, 190),
      },
      {
        id: "widget-settings",
        draw: (w) => <Home><Dim /><View style={styles.card}><T size={13} weight="semibold" style={{ marginBottom: 9 }}>OneLedger</T><Row label={w.phone.firstAction} value={w.short.send} /><Row hot label={w.phone.secondAction} value={w.short.ussd} /></View></Home>,
        touch: tap(124, 228),
      },
      { id: "pick-second", draw: (w) => <Wallpaper><StatusBar /><Sheet title={w.phone.secondAction}><ActionRows w={w} hot="scan" /></Sheet></Wallpaper>, touch: tap(182, 149) },
      { id: "widget-scan", draw: (w) => <Home widget={<SmallWidget w={w} second="scan" />} /> },
    ],
    lock: [
      customise,
      { id: "lock-slot", draw: (w) => <LockScreen w={w} slot={<View style={[styles.lockSlot, styles.slotEmpty]}><Feather name="plus" size={13} color={c.paper} /><T size={11} weight="semibold" color={c.paper}>{w.phone.addWidgets}</T></View>} />, touch: tap(178, 152) },
      {
        id: "lock-list",
        draw: (w) => <Wallpaper><StatusBar /><Sheet title={w.phone.addWidgets}><Row left={<OtherIcon size={20} color={c.apps[0]} />} label={w.phone.weather} /><Row left={<OtherIcon size={20} color={c.apps[1]} />} label={w.phone.calendar} /><Row hot left={<AppIcon size={20} />} label="OneLedger" /></Sheet></Wallpaper>,
        touch: tap(178, 192),
      },
      { id: "lock-action", draw: (w) => <Wallpaper><StatusBar /><Sheet title={w.phone.firstAction}><ActionRows w={w} hot="ussd" /></Sheet></Wallpaper>, touch: tap(182, 182) },
      { id: "lock-widget", draw: (w) => <LockScreen w={w} slot={<LockWidget w={w} />} />, touch: tap(178, 152) },
      { id: "ussd", draw: (w) => <UssdPage w={w} /> },
    ],
  },
  controls: {
    center: [
      { id: "home", draw: () => <Home />, touch: { kind: "down", x: 184, y: 22 } },
      { id: "cc", draw: () => <ControlCenter><View style={[styles.plus, { left: 14, top: 26 }]}><Feather name="plus" size={14} color={c.ink} /></View></ControlCenter>, touch: tap(42, 54) },
      { id: "cc-edit", draw: (w) => <ControlCenter><Pill hot label={w.phone.addControl} style={{ alignSelf: "center", bottom: 30 }} /></ControlCenter>, touch: tap(162, 426) },
      { id: "cc-list", draw: (w) => <ControlCenter><Sheet title="OneLedger"><Search /><ActionRows w={w} hot="scan" /></Sheet></ControlCenter>, touch: tap(182, 186) },
      { id: "cc-added", draw: () => <ControlCenter added="scan" />, touch: tap(192, 178) },
      { id: "scan", draw: (w) => <ScanPage w={w} /> },
    ],
    lock: [
      customise,
      { id: "lock-minus", draw: (w) => <LockScreen w={w}><View style={[styles.plus, { left: 8, bottom: 58 }]}><Feather name="minus" size={13} color={c.ink} /></View></LockScreen>, touch: tap(38, 402) },
      { id: "lock-controls", draw: (w) => <Wallpaper><Sheet title="OneLedger"><Search /><ActionRows w={w} hot="send" /></Sheet></Wallpaper>, touch: tap(182, 152) },
      { id: "lock-send", draw: (w) => <LockScreen w={w} left="send" />, touch: hold(39, 407) },
      sendPage,
    ],
  },
} satisfies Record<string, Record<string, Scene[]>>;

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  behind: { position: "absolute", left: 0, top: 0 },
  status: { position: "absolute", top: 10, left: 22, right: 20, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dock: { position: "absolute", left: 7, right: 7, bottom: 8, height: 54, borderRadius: 26, backgroundColor: c.glass, flexDirection: "row", justifyContent: "space-around", alignItems: "center", paddingHorizontal: 6 },
  widget: { backgroundColor: c.paper, overflow: "hidden" },
  half: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 4 },
  disc: { borderRadius: 99, alignItems: "center", justifyContent: "center" },
  menu: { position: "absolute", backgroundColor: c.sheet, borderRadius: 15, overflow: "hidden", minWidth: 122 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 11, height: 30 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  hot: { backgroundColor: c.lime },
  pill: { position: "absolute", borderRadius: 14, paddingHorizontal: 12, height: 26, justifyContent: "center", backgroundColor: c.sheet },
  editKey: { position: "absolute", top: 8, width: 38, height: 19, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.glass },
  plus: { position: "absolute", width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.sheet },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, padding: 14, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: c.sheet },
  card: { position: "absolute", left: 16, right: 16, top: 142, padding: 12, borderRadius: 20, backgroundColor: c.sheet },
  search: { flexDirection: "row", alignItems: "center", gap: 6, height: 27, paddingHorizontal: 9, borderRadius: 9, backgroundColor: c.line, marginBottom: 9 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, height: 30, paddingHorizontal: 8, borderRadius: 11, backgroundColor: c.paper, marginBottom: 5 },
  wide: { alignSelf: "stretch", height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", marginHorizontal: 6 },
  centred: { position: "absolute", left: 0, right: 0, textAlign: "center" },
  corner: { position: "absolute", bottom: 26, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: c.shade },
  lockSlot: { position: "absolute", top: 129, left: 24, right: 24, height: 44, borderRadius: 13, flexDirection: "row", gap: 7, alignItems: "center", justifyContent: "center" },
  slotEmpty: { borderWidth: 1.5, borderColor: c.glassLine },
  controls: { position: "absolute", top: 58, left: 14, right: 14, flexDirection: "row", flexWrap: "wrap", gap: 9 },
  control: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.glass },
  controlBig: { width: 89, height: 80, borderRadius: 25, flexDirection: "row", gap: 12 },
  settings: { backgroundColor: c.sheet, paddingTop: 40, paddingHorizontal: 12 },
  sideKey: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", backgroundColor: c.glass },
  page: { backgroundColor: c.cream, paddingTop: 42, paddingHorizontal: 14 },
  field: { backgroundColor: c.paper, borderWidth: 1, borderColor: c.line, borderRadius: 11, padding: 9, marginBottom: 8, gap: 1 },
  fieldRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  go: { height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.orange, marginTop: 4 },
  finder: { position: "absolute", top: 138, left: 45, width: 126, height: 126, borderRadius: 22, borderWidth: 3, borderColor: c.lime, alignItems: "center", justifyContent: "center" },
  siri: { position: "absolute", left: 14, right: 14, bottom: 74, borderRadius: 20, paddingVertical: 13, paddingHorizontal: 12, backgroundColor: c.paper },
});
