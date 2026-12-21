import Feather from "@expo/vector-icons/Feather";
import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";

import { radii, space } from "@/theme/tokens";

import { Text } from "./Text";
import { SoftIconTile } from "./BrandIcon";
import { fonts } from "@/theme/typography";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { getMessages } from "@/i18n/messages";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

/**
 * A titled group of rows in one bordered surface, hairlines between rows: the
 * platform's grouped-list pattern, instead of a card (or a button) per row.
 */
export function ListGroup({
  title,
  footer,
  children,
  variant = "default",
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
  variant?: "default" | "menu";
}) {
  const styles = useStyles();
  const rows = Children.toArray(children).filter(isValidElement) as ReactElement<{ divider?: boolean }>[];
  return (
    <View style={[styles.group, variant === "menu" && styles.menuGroup]}>
      {title && variant !== "menu" ? (
        <Text variant="caption" color="textMuted" accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      ) : null}
      <View style={[styles.surface, variant === "menu" && styles.menuSurface]}>
        {title && variant === "menu" ? <Text variant="caption" color="menuText" accessibilityRole="header" style={styles.menuTitle}>{title}</Text> : null}
        {rows.map((row, index) => cloneElement(row, { divider: index < rows.length - 1 }))}
      </View>
      {footer ? (
        <Text variant="caption" color="textMuted" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One row: optional leading icon, a label with an optional one-line hint, an
 * optional value or badge on the right, then a chevron (or an "opens the web"
 * arrow) when it navigates. With `onToggle` it is a settings switch instead.
 * At least 48pt tall.
 */
export function ListRow({
  icon,
  label,
  hint,
  value,
  onPress,
  external = false,
  destructive = false,
  toggle,
  onToggle,
  toggleDisabled = false,
  role = "button",
  a11yLabel,
  divider = false,
  variant = "default",
  selected,
  valueBelow = false,
  expanded,
}: {
  icon?: FeatherName;
  label: string;
  hint?: string;
  /** Right-aligned text or a badge. */
  value?: ReactNode;
  onPress?: () => void;
  /** Shows the "opens outside the app" arrow instead of a chevron. */
  external?: boolean;
  destructive?: boolean;
  /** Current state of a switch row (use with `onToggle`). */
  toggle?: boolean;
  onToggle?: (next: boolean) => void;
  toggleDisabled?: boolean;
  role?: "button" | "link" | "radio";
  /** Overrides the spoken label (default: the label). */
  a11yLabel?: string;
  /** Set by ListGroup: draw a hairline under the row. */
  divider?: boolean;
  variant?: "default" | "menu";
  /** A selection row: renders a check instead of a navigation chevron. */
  selected?: boolean;
  /** Long account values belong under the label, rather than a narrow trailing column. */
  valueBelow?: boolean;
  /** A row that opens more rows below it: an up or down chevron, and the state is spoken. */
  expanded?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const menu = variant === "menu";
  const tone = destructive ? colors.danger : menu ? colors.accent : colors.textSecondary;
  const body = (
    <>
      {icon ? menu ? (
        <SoftIconTile name={icon}/>
      ) : <Feather name={icon} size={16} color={tone} /> : null}
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={menu ? undefined : 1} style={[menu && styles.menuLabel, destructive ? { color: colors.danger } : selected ? { color: colors.accent } : undefined]}>
          {label}
        </Text>
        {hint ? (
          <Text variant="caption" color="textMuted" numberOfLines={menu ? undefined : 2} style={menu ? styles.menuHint : undefined}>
            {hint}
          </Text>
        ) : null}
        {valueBelow && typeof value === "string" ? <Text selectable variant="label" color={menu ? "menuMuted" : "textSecondary"} style={{ flexShrink: 1 }}>{value}</Text> : null}
      </View>
      {typeof value === "string" ? valueBelow ? null : (
        <Text variant="label" color="textMuted" numberOfLines={1} ellipsizeMode="middle" style={menu ? styles.value : undefined}>
          {value}
        </Text>
      ) : (
        value
      )}
      {onToggle ? (
        // The height is on a wrapper: given to the switch itself, iOS draws it at the top of the box.
        <View style={menu ? styles.switch : undefined}>
          <Switch
            value={!!toggle}
            onValueChange={onToggle}
            disabled={toggleDisabled}
            accessibilityLabel={a11yLabel ?? label}
            trackColor={{ true: colors.accentSolid }}
          />
        </View>
      ) : selected ? (
        <Feather name="check" size={20} color={colors.accent} />
      ) : onPress && !destructive && selected === undefined ? (
        <Feather name={external ? "external-link" : expanded === undefined ? "chevron-right" : expanded ? "chevron-up" : "chevron-down"} size={menu ? 20 : external ? 14 : 16} color={menu ? colors.menuMuted : colors.textMuted} />
      ) : null}
      {divider && menu ? <View pointerEvents="none" style={[styles.insetDivider, { left: icon ? 66 : 18 }]} /> : null}
    </>
  );

  const frame = [styles.row, menu && styles.menuRow, divider && !menu && styles.divider];
  if (onPress) {
    return (
      <Pressable
        accessibilityRole={role}
        accessibilityLabel={a11yLabel ?? label}
        accessibilityHint={menu && external ? getMessages().insights.ds.opensInBrowser : hint}
        accessibilityValue={typeof value === "string" ? { text: value } : undefined}
        accessibilityState={selected !== undefined ? { selected, checked: selected } : expanded !== undefined ? { expanded } : undefined}
        onPress={onPress}
        style={({ pressed }) => [...frame, pressed && styles.pressed]}
      >
        {body}
      </Pressable>
    );
  }
  return <View style={frame}>{body}</View>;
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  group: { gap: space[1] },
  title: { textTransform: "uppercase", letterSpacing: 0.6, paddingHorizontal: space[1] },
  footer: { paddingHorizontal: space[1] },
  surface: {
    backgroundColor: colors.surface,
    borderRadius: radii.control,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.borderSubtle,
    overflow: "hidden",
  },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSubtle },
  pressed: { backgroundColor: colors.accentBg },
  text: { flex: 1, gap: 1 },
  menuGroup: { gap: space[2] },
  menuTitle: { textTransform: "uppercase", letterSpacing: 0.85, paddingHorizontal: 18, paddingTop: 17, paddingBottom: 5, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  menuSurface: { borderRadius: 28, borderWidth: 0, boxShadow: `0 7px 22px ${withAlpha(colors.creativeShadow, 0.035)}` },
  menuRow: { minHeight: 66, paddingHorizontal: 18, paddingVertical: 15, gap: 14 },
  menuLabel: { color: colors.menuText, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23 },
  menuHint: { color: colors.menuMuted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, paddingTop: 2 },
  insetDivider: { position: "absolute", right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.menuSeparator },
  value: { flexShrink: 1, maxWidth: 110 },
  switch: { minHeight: 44, justifyContent: "center" },
}));
