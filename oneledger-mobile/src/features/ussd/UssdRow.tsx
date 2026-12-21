import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { PressableScale, Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { serviceLogo } from "../../../../web/shared/institutions";
import { friendlyTemplate, spokenTemplate } from "./text";
import { categoryLabel, type ServiceCodeListItem } from "./types";

/** One place every list of codes opens a code from: search results, favourites, recents. */
export function openUssdCode(slug: string) {
  router.push({ pathname: "/ussd/[slug]", params: { slug } });
}

export const USSD_ROW_MIN_HEIGHT = 68;

/**
 * A directory entry: provider logo tile, the service name (two lines at most), the
 * provider as a secondary line, the code in a monospace chip with placeholders shown as
 * friendly tokens, a small category badge, and a trailing favourite star with a 44pt
 * hit target. The whole left side opens the code's own page.
 */
export function UssdRow({
  code,
  favourite,
  readOnly = false,
  first = false,
  onStar,
}: {
  code: ServiceCodeListItem;
  favourite: boolean;
  readOnly?: boolean;
  first?: boolean;
  onStar: (code: ServiceCodeListItem, isFavourite: boolean) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const words = useMessages().connect.ussd;
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <PressableScale
        accessibilityRole="link"
        accessibilityLabel={code.name}
        accessibilityHint={words.rowHint(code.provider, spokenTemplate(code.template))}
        disabled={readOnly}
        accessibilityState={{ disabled: readOnly }}
        onPress={() => openUssdCode(code.slug)}
        style={styles.main}
      >
        <ProviderLogo logo={serviceLogo(code.providerSlug, code.category)} name={code.provider || code.name} size={44} />
        <View style={styles.text}>
          <Text variant="bodyStrong" numberOfLines={1}>{code.name}</Text>
          <View style={styles.meta}>
            <View style={styles.chip} testID="ussd-code-chip">
              <Text variant="caption" numberOfLines={1} style={styles.mono}>{friendlyTemplate(code.template)}</Text>
            </View>
            <Text variant="caption" color="textSecondary" numberOfLines={1} style={styles.sub}>
              {[code.provider, categoryLabel(code.category)].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </View>
      </PressableScale>
      {!readOnly ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={favourite ? words.removeNamed(code.name) : words.addNamed(code.name)}
          accessibilityState={{ selected: favourite }}
          onPress={() => onStar(code, favourite)}
          style={styles.star}
        >
          <Feather name="star" size={22} color={favourite ? colors.accent : colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  divider: { borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  main: { flex: 1, minWidth: 0, minHeight: USSD_ROW_MIN_HEIGHT, flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3] },
  text: { flex: 1, minWidth: 0, gap: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: space[2], marginTop: 2 },
  sub: { flexShrink: 1, minWidth: 0 },
  // The code never shrinks for the provider line; only the provider line truncates.
  chip: { maxWidth: "100%", flexShrink: 0, paddingHorizontal: space[2], paddingVertical: 2, borderRadius: radii.control, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.borderSubtle },
  mono: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 12, lineHeight: 17 },
  star: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET + space[2], alignItems: "center", justifyContent: "center" },
}));
