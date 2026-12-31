import { useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";

import { Button, Chip, SegmentedControl, Text } from "@/components/ds";
import { useMotionReduced } from "@/motion/preferences";
import { radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { AVATAR_COLORS, SKIN_TONES, STICKER_CATEGORIES, stickersFor, type Avatar } from "./model";
import { swatchRow, withSkinTone } from "./picker-layout";
import { canDrawSticker } from "./drawable";
import type { Gender } from "./gender";
import { SelectedBadge } from "./SelectedBadge";
import { StickerPager } from "./StickerPager";
import { LEGACY_STICKERS, stickerById, stickerFits, type StickerCategory } from "./stickers";
import { getMessages, useMessages } from "@/i18n/messages";

const KINDS = ["initials", "sticker", "photo"] as const;
const CATEGORIES = [...STICKER_CATEGORIES.map((c) => c.id), "classic"] as const;
type Category = StickerCategory | "classic";

/** The stickers offered in a category: ones that fit the person and that this phone can draw. */
function offered(category: Category, tone: number, gender: Gender | null) {
  const all = category === "classic" ? LEGACY_STICKERS : stickersFor(category, tone).filter((s) => stickerFits(s.id, gender));
  return all.filter((s) => canDrawSticker(s.glyph));
}
/** The first sticker for someone who has none: a man, a woman, or a person who shows neither. */
function firstSticker(tone: number, gender: Gender | null): string {
  const people = offered("people", tone, gender);
  const fits = gender ? people.find((s) => s.id.startsWith(gender === "male" ? "man" : "woman")) : people.find((s) => stickerFits(s.id, "male") && stickerFits(s.id, "female"));
  return (fits ?? people[0] ?? LEGACY_STICKERS[0]).id;
}

/** Initials, a sticker or a photo: one choice at a time, with only that choice's controls. */
export function AvatarPicker({ avatar, gender = null, onChange, savedPath, hasPhoto, picking, busy, onChoosePhoto, width, bleed }: {
  avatar: Avatar;
  /** Only stickers that fit it are offered. */
  gender?: Gender | null;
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
  const t = useMessages().account.profile;
  const current = stickerById(avatar.sticker) as { category?: StickerCategory; tone?: number } | undefined;
  const categories = CATEGORIES.filter((c) => offered(c, 0, gender).length > 0);
  const [wanted, setCategory] = useState<Category>(() => current?.category ?? (avatar.sticker ? "classic" : "people"));
  // An older phone may be able to draw nothing in the category their sticker is from.
  const category = categories.includes(wanted) ? wanted : categories[0] ?? "classic";
  // Skin tone and background share one row: only one is on screen at a time.
  const [styling, setStyling] = useState<"tone" | "background">("tone");
  const [tone, setTone] = useState<number>(current?.tone ?? 0);
  // Looking at Initials or Photo and coming back keeps the sticker they had chosen.
  const [lastSticker, setLastSticker] = useState<string | null>(avatar.sticker);

  function changeKind(kind: Avatar["kind"]) {
    onChange({
      kind,
      color: avatar.color,
      sticker: kind === "sticker" ? avatar.sticker || lastSticker || firstSticker(tone, gender) : null,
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

  // Only people stickers come in skin tones.
  const tones = avatar.kind === "sticker" && category !== "classic";

  return (
    <>
      <SegmentedControl label={t.avatarType} options={KINDS.map((value) => ({ value, label: t.kinds[value] }))} value={avatar.kind} onChange={changeKind} />

      {avatar.kind === "sticker" ? (
        <>
          <View style={layout.stickers}>
            <CategoryTabs categories={categories} value={category} onChange={setCategory} bleed={bleed} />
            <StickerPager
              key={`${category}:${width}:${gender}`}
              stickers={offered(category, tone, gender)}
              selected={avatar.sticker}
              width={width}
              bleed={bleed}
              onSelect={changeSticker}
            />
          </View>
        </>
      ) : null}

      {avatar.kind === "photo" ? (
        <View style={layout.photo}>
          <Button label={hasPhoto ? t.chooseAnother : t.choosePhoto} variant="secondary" fullWidth loading={picking} disabled={busy} onPress={onChoosePhoto} />
          <Text variant="caption" color="menuMuted">{t.photoNote}</Text>
        </View>
      ) : (
        <View style={layout.field}>
          {tones ? (
            <View style={layout.styling}>
              <Chip label={t.skinTone} selected={styling === "tone"} onPress={() => setStyling("tone")} />
              <Chip label={t.background} selected={styling === "background"} onPress={() => setStyling("background")} />
            </View>
          ) : <Text variant="label" color="textSecondary">{t.background}</Text>}
          {tones && styling === "tone" ? (
            <SwatchRow label={t.skinTone} width={width}>
              {/* No font family on the hands: iOS draws emoji wrongly with one. */}
              {SKIN_TONES.map((s) => (
                <Swatch key={s.index} label={t.toneLabel(t.tones[s.index] ?? s.label)} selected={tone === s.index} onPress={() => changeTone(s.index)} width={width}>
                  {(size) => <Text allowFontScaling={false} style={{ fontSize: Math.round(size * 0.5), lineHeight: Math.round(size * 0.68), textAlign: "center", fontFamily: undefined }}>{`🖐${s.modifier}`}</Text>}
                </Swatch>
              ))}
            </SwatchRow>
          ) : (
            <SwatchRow label={t.background} width={width}>
              {(Object.keys(AVATAR_COLORS) as Avatar["color"][]).map((key) => (
                <Swatch key={key} label={t.colorLabel(t.colors[key])} selected={avatar.color === key} onPress={() => onChange({ ...avatar, color: key })} width={width} fill={AVATAR_COLORS[key].bg} />
              ))}
            </SwatchRow>
          )}
        </View>
      )}
    </>
  );
}

/** One line that scrolls sideways to the edge of the surface. It never wraps. */
function CategoryTabs({ categories, value, onChange, bleed }: { categories: readonly Category[]; value: Category; onChange: (next: Category) => void; bleed: number }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const opened = useRef(false);
  const reduced = useMotionReduced();
  const t = useMessages().account.profile;
  /** Keep the chosen category, and its neighbours, in view on a narrow phone. */
  function reveal(id: Category, animated: boolean) {
    const index = categories.indexOf(id);
    if (index >= categories.length - 2) scroll.current?.scrollToEnd({ animated });
    else if (index <= 1) scroll.current?.scrollTo({ x: 0, animated });
  }
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={t.stickerCategories}
      onContentSizeChange={() => { if (!opened.current) { opened.current = true; reveal(value, false); } }}
      style={{ marginHorizontal: -bleed }}
      contentContainerStyle={[layout.tabs, { paddingHorizontal: bleed }]}
    >
      {categories.map((c) => (
        <Chip key={c} label={t.categories[c]} selected={value === c} onPress={() => { onChange(c); reveal(c, !reduced); }} />
      ))}
    </ScrollView>
  );
}

function SwatchRow({ label, width, children }: { label: string; width: number; children: ReactNode }) {
  const { gap, inset } = swatchRow(width);
  return <View accessibilityLabel={label} style={[layout.swatches, { gap, marginHorizontal: inset }]}>{children}</View>;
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
  const t = getMessages().account.profile;
  if (avatar.kind === "sticker") {
    const sticker = stickerById(avatar.sticker);
    return t.preview(sticker && !canDrawSticker(sticker.glyph) ? t.yourInitials : stickerName(avatar.sticker) ?? t.stickerWord);
  }
  return t.preview(avatar.kind === "photo" && hasPhoto ? t.yourPhoto : t.yourInitials);
}

/** A sticker's name in the chosen language where the catalog has it; people stickers keep their English names. */
export function stickerName(id: string | null | undefined): string | undefined {
  const sticker = stickerById(id);
  return sticker && (getMessages().account.profile.legacy[sticker.id] ?? sticker.label);
}

const layout = StyleSheet.create({
  stickers: { gap: space[1] },
  // With the 32pt chip this is a 44pt band, so the whole touch area is inside the scroller.
  tabs: { gap: space[2], paddingVertical: 6, alignItems: "center" },
  field: { gap: space[2] },
  styling: { flexDirection: "row", gap: space[2] },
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
