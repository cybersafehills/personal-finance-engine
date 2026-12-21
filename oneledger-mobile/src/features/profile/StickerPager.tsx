import Feather from "@expo/vector-icons/Feather";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";

import { Text } from "@/components/ds";
import { useMotionReduced } from "@/motion/preferences";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { chunk, GRID_GAP, ROWS_PER_PAGE, stickerGrid } from "./picker-layout";
import { SelectedBadge } from "./SelectedBadge";
import { useMessages } from "@/i18n/messages";

type Sticker = { id: string; glyph: string; label: string };

/**
 * Stickers on a strict grid, three rows at a time. More stickers are a swipe, or a tap on
 * the arrows, away, so the page never becomes a wall of emoji. Cells are laid out in
 * explicit rows (no wrapping), so a short row keeps its columns and starts on the left.
 * Give it a `key` that changes with the category and width: it opens on the page that
 * holds the chosen sticker.
 */
export function StickerPager({ stickers, selected, width, bleed, onSelect }: {
  stickers: readonly Sticker[];
  selected: string | null;
  width: number;
  /** The container's side padding: pages slide to its edge instead of being cut short. */
  bleed: number;
  onSelect: (id: string) => void;
}) {
  const styles = useStyles();
  const t = useMessages().account.profile;
  const reduced = useMotionReduced();
  const scroll = useRef<ScrollViewInstance>(null);
  /** The page an arrow is moving to; scroll positions on the way there are ignored. */
  const target = useRef<number | null>(null);
  const opened = useRef(false);
  const { columns, cell } = stickerGrid(width);
  const perPage = columns * ROWS_PER_PAGE;
  const pages = chunk(stickers, perPage);
  const pageWidth = width + bleed * 2;
  const [first] = useState(() => Math.max(0, Math.floor(stickers.findIndex((s) => s.id === selected) / perPage)));
  const [offset] = useState(() => ({ x: first * pageWidth, y: 0 }));
  const [page, setPage] = useState(first);

  function go(next: number) {
    target.current = next;
    setPage(next);
    scroll.current?.scrollTo({ x: next * pageWidth, animated: !reduced });
  }
  function follow(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const position = event.nativeEvent.contentOffset.x / pageWidth;
    const nearest = Math.max(0, Math.min(pages.length - 1, Math.round(position)));
    if (Math.abs(position - nearest) > 0.02) return;
    if (target.current !== null && target.current !== nearest) return;
    target.current = null;
    setPage(nearest);
  }

  return (
    <View style={styles.wrap}>
      <ScrollView
        ref={scroll}
        testID="sticker-pages"
        horizontal
        pagingEnabled
        scrollEnabled={pages.length > 1}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentOffset={offset}
        // Android can drop an offset set before the pages are measured.
        onContentSizeChange={() => {
          if (opened.current) return;
          opened.current = true;
          if (first > 0) scroll.current?.scrollTo({ ...offset, animated: false });
        }}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => { target.current = null; }}
        onScroll={follow}
        onMomentumScrollEnd={follow}
        accessibilityLabel={t.chooseSticker}
        style={{ marginHorizontal: -bleed }}
      >
        {pages.map((items, index) => (
          <View
            key={index}
            // Off-screen pages are reached with the arrows, not by focusing something unseen.
            accessibilityElementsHidden={index !== page}
            importantForAccessibility={index === page ? "auto" : "no-hide-descendants"}
            style={[styles.page, { width: pageWidth, paddingHorizontal: bleed }]}
          >
            {chunk(items, columns).map((row) => (
              <View key={row[0].id} testID="sticker-row" style={styles.row}>
                {row.map((sticker) => {
                  const on = sticker.id === selected;
                  return (
                    <Pressable
                      key={sticker.id}
                      accessibilityRole="button"
                      accessibilityLabel={t.stickerLabel(t.legacy[sticker.id] ?? sticker.label)}
                      accessibilityState={{ selected: on }}
                      onPress={() => onSelect(sticker.id)}
                      style={({ pressed }) => [styles.cell, { width: cell, height: cell }, pressed && styles.pressed, on && styles.selected]}
                    >
                      {/* Sized from the cell, so larger text never clips it. No font family: iOS draws emoji wrongly with one. */}
                      <Text allowFontScaling={false} style={{ fontSize: Math.round(cell * 0.56), lineHeight: Math.round(cell * 0.74), textAlign: "center", fontFamily: undefined }}>{sticker.glyph}</Text>
                      {on ? <SelectedBadge /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
      {pages.length > 1 ? (
        <View style={styles.pager}>
          <Arrow icon="chevron-left" label={t.previous} disabled={page === 0} onPress={() => go(page - 1)} />
          <Text variant="label" color="menuMuted" tabular accessibilityLabel={t.pageA11y(page + 1, pages.length)} accessibilityLiveRegion="polite">
            {t.page(page + 1, pages.length)}
          </Text>
          <Arrow icon="chevron-right" label={t.next} disabled={page === pages.length - 1} onPress={() => go(page + 1)} />
        </View>
      ) : null}
    </View>
  );
}

function Arrow({ icon, label, disabled, onPress }: { icon: "chevron-left" | "chevron-right"; label: string; disabled: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.arrow, pressed && styles.pressed, disabled && styles.disabled]}>
      <Feather name={icon} size={20} color={colors.menuText} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  wrap: { gap: space[2] },
  // Room above the first row for the selected badge, which sits on the cell's corner.
  page: { gap: GRID_GAP, paddingVertical: space[1] },
  row: { flexDirection: "row", gap: GRID_GAP },
  cell: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control + space[1],
    borderCurve: "continuous",
    borderWidth: 2,
    borderColor: colors.menuCanvas,
    backgroundColor: colors.menuCanvas,
  },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentBg },
  pressed: { backgroundColor: colors.accentBg },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  arrow: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: "center", justifyContent: "center", borderRadius: radii.pill, backgroundColor: colors.menuCanvas },
  disabled: { opacity: 0.4 },
}));
