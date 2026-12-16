import { useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";

import { Button, Chip, SegmentedControl, Text } from "@/components/ds";
import { useMotionReduced } from "@/motion/preferences";
import { radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { AVATAR_COLORS, SKIN_TONES, STICKER_CATEGORIES, stickersFor, type Avatar } from "./model";
import { swatchRow, withSkinTone } from "./picker-layout";
import { SelectedBadge } from "./SelectedBadge";
import { StickerPager } from "./StickerPager";
import { LEGACY_STICKERS, stickerById, type StickerCategory } from "./stickers";

const KINDS = [{ value: "initials", label: "Initials" }, { value: "sticker", label: "Sticker" }, { value: "photo", label: "Photo" }] as const;
const CATEGORIES = [...STICKER_CATEGORIES, { id: "classic", label: "Classic" }] as const;
type Category = StickerCategory | "classic";

/** Initials, a sticker or a photo: one choice at a time, with only that choice's controls. */
export function AvatarPicker({ avatar, onChange, savedPath, hasPhoto, picking, busy, onChoosePhoto, width, bleed }: {
  avatar: Avatar;
  onChange: (next: Avatar) => void;
  /** Storage path of the photo already saved, if any. */
  savedPath: string | null;
  hasPhoto: boolean;
  picking: boolean;
  busy: boolean;
  onChoosePhoto: () => void;
  /** Measured width available to the controls. */
  width: number;
  /** The surrounding surface's side padding: scrolling rows run to its edge. */
  bleed: number;
}) {
  const current = stickerById(avatar.sticker) as { category?: StickerCategory; tone?: number } | undefined;
  const [category, setCategory] = useState<Category>(() => current?.category ?? (avatar.sticker ? "classic" : "people"));
  const [tone, setTone] = useState<number>(current?.tone ?? 0);
  // Looking at Initials or Photo and coming back keeps the sticker they had chosen.
  const [lastSticker, setLastSticker] = useState<string | null>(avatar.sticker);

  function changeKind(kind: Avatar["kind"]) {
    onChange({
      kind,
      color: avatar.color,
      sticker: kind === "sticker" ? avatar.sticker || lastSticker || stickersFor("people", tone)[0].id : null,
      path: kind === "photo" ? savedPath : null,
      ...(kind === "initials" ? { chosen: true as const } : {}),
    });
  }
  function changeSticker(sticker: string) {
    setLastSticker(sticker);
    onChange({ ...avatar, sticker });
  }
  function changeTone(next: number) {
    setTone(next);
    // The chosen person takes the new tone too, so the preview and the grid agree.
    const retoned = avatar.sticker && withSkinTone(avatar.sticker, next);
    if (retoned && retoned !== avatar.sticker) changeSticker(retoned);
  }

  return (
    <>
      <SegmentedControl label="Avatar type" options={KINDS} value={avatar.kind} onChange={changeKind} />

      {avatar.kind === "sticker" ? (
        <>
          <View style={layout.stickers}>
            <CategoryTabs value={category} onChange={setCategory} bleed={bleed} />
            <StickerPager
              key={`${category}:${width}`}
              stickers={category === "classic" ? LEGACY_STICKERS : stickersFor(category, tone)}
              selected={avatar.sticker}
              width={width}
              bleed={bleed}
              onSelect={changeSticker}
            />
          </View>
          {category !== "classic" ? (
            <SwatchRow label="Skin tone" width={width}>
              {/* No font family on the hands: iOS draws emoji wrongly with one. */}
              {SKIN_TONES.map((t) => (
                <Swatch key={t.index} label={`${t.label} skin tone`} selected={tone === t.index} onPress={() => changeTone(t.index)} width={width}>
                  {(size) => <Text allowFontScaling={false} style={{ fontSize: Math.round(size * 0.5), lineHeight: Math.round(size * 0.68), textAlign: "center", fontFamily: undefined }}>{`🖐${t.modifier}`}</Text>}
                </Swatch>
              ))}
            </SwatchRow>
          ) : null}
        </>
      ) : null}

      {avatar.kind === "photo" ? (
        <View style={layout.photo}>
          <Button label={hasPhoto ? "Choose another photo" : "Choose a photo"} variant="secondary" fullWidth loading={picking} disabled={busy} onPress={onChoosePhoto} />
          <Text variant="caption" color="menuMuted">Choose and crop one image. It uploads privately when you save.</Text>
        </View>
      ) : (
        <SwatchRow label="Background" width={width}>
          {(Object.keys(AVATAR_COLORS) as Avatar["color"][]).map((key) => (
            <Swatch key={key} label={`${key} background`} selected={avatar.color === key} onPress={() => onChange({ ...avatar, color: key })} width={width} fill={AVATAR_COLORS[key].bg} />
          ))}
        </SwatchRow>
      )}
    </>
  );
}

/** One line that scrolls sideways to the edge of the surface. It never wraps. */
function CategoryTabs({ value, onChange, bleed }: { value: Category; onChange: (next: Category) => void; bleed: number }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const opened = useRef(false);
  const reduced = useMotionReduced();
  /** Keep the chosen category, and its neighbours, in view on a narrow phone. */
  function reveal(id: Category, animated: boolean) {
    const index = CATEGORIES.findIndex((c) => c.id === id);
    if (index >= CATEGORIES.length - 2) scroll.current?.scrollToEnd({ animated });
    else if (index <= 1) scroll.current?.scrollTo({ x: 0, animated });
  }
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel="Sticker categories"
      onContentSizeChange={() => { if (!opened.current) { opened.current = true; reveal(value, false); } }}
      style={{ marginHorizontal: -bleed }}
      contentContainerStyle={[layout.tabs, { paddingHorizontal: bleed }]}
    >
      {CATEGORIES.map((c) => (
        <Chip key={c.id} label={c.label} selected={value === c.id} onPress={() => { onChange(c.id); reveal(c.id, !reduced); }} />
      ))}
    </ScrollView>
  );
}

function SwatchRow({ label, width, children }: { label: string; width: number; children: ReactNode }) {
  const { gap, inset } = swatchRow(width);
  return (
    <View style={layout.field}>
      <Text variant="label" color="textSecondary">{label}</Text>
      <View accessibilityLabel={label} style={[layout.swatches, { gap, marginHorizontal: inset }]}>{children}</View>
    </View>
  );
}

/** A round option. It fills its slot under the sticker columns, or sits inside a 44pt one where slots touch. */
function Swatch({ label, selected, onPress, width, fill, children }: { label: string; selected: boolean; onPress: () => void; width: number; fill?: string; children?: (size: number) => ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { cell, disc } = swatchRow(width);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [styles.target, { width: cell, height: cell }, pressed && styles.pressed]}>
      <View style={[styles.disc, { width: disc, height: disc, backgroundColor: fill ?? (selected ? colors.accentBg : colors.menuCanvas) }, !!fill && styles.filled, selected && styles.selected]}>
        {children?.(disc)}
        {selected ? <SelectedBadge /> : null}
      </View>
    </Pressable>
  );
}

/** What the preview shows, for people who hear the page. */
export function describeAvatar(avatar: Avatar, hasPhoto: boolean): string {
  if (avatar.kind === "sticker") return `Avatar preview: ${stickerById(avatar.sticker)?.label ?? "sticker"}`;
  return avatar.kind === "photo" && hasPhoto ? "Avatar preview: your photo" : "Avatar preview: your initials";
}

const layout = StyleSheet.create({
  stickers: { gap: space[1] },
  // With the 32pt chip this is a 44pt band, so the whole touch area is inside the scroller.
  tabs: { gap: space[2], paddingVertical: 6, alignItems: "center" },
  field: { gap: space[1] },
  swatches: { flexDirection: "row" },
  photo: { gap: space[3] },
});

const useStyles = makeStyles((colors) => StyleSheet.create({
  target: { alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
  disc: { borderRadius: radii.pill, borderWidth: 2, borderColor: colors.menuCanvas, alignItems: "center", justifyContent: "center" },
  filled: { borderWidth: 1, borderColor: colors.borderStrong },
  selected: { borderWidth: 2, borderColor: colors.accent },
}));
