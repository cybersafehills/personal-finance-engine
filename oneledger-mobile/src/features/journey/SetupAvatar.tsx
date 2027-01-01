// The avatar on the name step: a small, optional box under the gender answer. It shows the
// sticker the person was just given, lets a finger slide through its skin tones, and opens the
// full choice when the picture is tapped. Nothing here is needed to go on.
import Feather from "@expo/vector-icons/Feather";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from "react-native";

import { Button, Text } from "@/components/ds";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { Avatar } from "@/features/profile/Avatar";
import { AvatarPicker, describeAvatar } from "@/features/profile/AvatarPicker";
import { canDrawSticker } from "@/features/profile/drawable";
import type { Gender } from "@/features/profile/gender";
import { avatarForGender, DEFAULT_AVATAR, resolveAvatar, SKIN_TONES, type Avatar as AvatarValue } from "@/features/profile/model";
import { pickProfilePhoto } from "@/features/profile/photo-picker";
import { withSkinTone } from "@/features/profile/picker-layout";
import { getProfile, saveProfile } from "@/features/profile/service";
import { stickerById } from "@/features/profile/stickers";
import { getMessages, useMessages } from "@/i18n";
import { journey as c, SKIN_SWATCHES } from "@/theme/journey-art";
import { space } from "@/theme/tokens";

const SHEET_MAX_WIDTH = 520;

/** What they chose, held until the step is saved. */
export function useSetupAvatar(userId: string | null, gender: Gender | null) {
  const [chosen, setChosen] = useState<AvatarValue | null>(null);
  const [photo, setPhoto] = useState<{ uri: string; base64: string } | null>(null);
  const [saved, setSaved] = useState<{ avatar: AvatarValue; photoUrl: string | null } | null>(null);
  const touched = useRef(false);
  /** Set once an avatar was saved here, so a later change of answer replaces it too. */
  const stored = useRef(false);
  const failedOnce = useRef(false);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    // Coming back to setup shows the avatar already saved, not a new automatic one.
    void getProfile(userId, "").then((p) => { if (active) setSaved({ avatar: p.avatar, photoUrl: p.photoUrl }); }).catch(() => {});
    return () => { active = false; };
  }, [userId]);
  const automatic = resolveAvatar(DEFAULT_AVATAR, userId ?? "", gender);
  const base = chosen ?? saved?.avatar;
  // An avatar that no longer fits the answer gives way to one that does.
  const avatar = base && userId ? avatarForGender(base, userId, null, gender) : automatic;
  return {
    avatar,
    photoUrl: photo?.uri ?? saved?.photoUrl ?? null,
    savedPath: saved?.avatar.path ?? null,
    choose(next: AvatarValue) {
      touched.current = true;
      failedOnce.current = false;
      setChosen(next);
    },
    choosePhoto(next: { uri: string; base64: string }) {
      touched.current = true;
      failedOnce.current = false;
      setPhoto(next);
      setChosen({ ...avatar, kind: "photo", path: null, sticker: null });
    },
    /** Saves only what they changed. It says so once when that fails; pressing again goes on without it. */
    async save(first: string, last: string): Promise<{ ok: true } | { ok: false; message: string }> {
      const outdated = stored.current && avatar !== base;
      if (!userId || !(touched.current || outdated) || failedOnce.current) return { ok: true };
      if (!gender && !stored.current) return { ok: true };
      try {
        const next = await saveProfile(userId, first, last, avatar, avatar.kind === "photo" ? (photo?.base64 ?? null) : null);
        touched.current = false;
        stored.current = true;
        setChosen(next);
        setSaved((now) => ({ avatar: next, photoUrl: now?.photoUrl ?? null }));
        return { ok: true };
      } catch {
        failedOnce.current = true;
        return { ok: false, message: getMessages().account.profile.setupAvatarFailed };
      }
    },
  };
}

export type SetupAvatarState = ReturnType<typeof useSetupAvatar>;

export function SetupAvatar({ state, gender, name, busy }: { state: SetupAvatarState; gender: Gender; name: string; busy: boolean }) {
  const t = useMessages().account.profile;
  const window = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { avatar, photoUrl, savedPath } = state;
  const sticker = avatar.kind === "sticker" ? (stickerById(avatar.sticker) as { id: string; glyph: string; tone?: number } | undefined) : undefined;
  // Only people come in skin tones; a cat, their initials or a sticker this phone cannot draw do not.
  const toned = !!sticker && canDrawSticker(sticker.glyph) && withSkinTone(sticker.id, 5) !== withSkinTone(sticker.id, 0);

  async function choosePhoto() {
    setPicking(true);
    setProblem(null);
    try {
      const next = await pickProfilePhoto();
      if (next) state.choosePhoto(next);
    } catch {
      setProblem(t.photoFailed);
    } finally {
      setPicking(false);
    }
  }

  return (
    <View testID="setup-avatar" style={styles.box}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.changeAvatar} accessibilityHint={describeAvatar(avatar, !!photoUrl)} disabled={busy} onPress={() => { Keyboard.dismiss(); setOpen(true); }} hitSlop={6}>
        <Avatar name={name || "?"} size={48} avatar={avatar} photoUrl={photoUrl} />
        <View style={styles.pencil}><Feather name="edit-2" size={10} color={c.onAmber} /></View>
      </Pressable>
      <View style={styles.side}>
        {toned ? <ToneSlider tone={sticker?.tone ?? 0} disabled={busy} onChange={(tone) => state.choose({ ...avatar, sticker: withSkinTone(sticker!.id, tone) })} /> : null}
        <Text variant="caption" style={styles.note}>{toned ? t.setupAvatarTone : t.setupAvatarTap}</Text>
      </View>
      <DynamicSheet visible={open} onClose={() => setOpen(false)} maxWidth={SHEET_MAX_WIDTH}>
        <Text variant="heading" accessibilityRole="header">{t.changeAvatar}</Text>
        <View style={styles.preview}><Avatar name={name || "?"} size={80} avatar={avatar} photoUrl={photoUrl} /></View>
        <AvatarPicker
          avatar={avatar}
          gender={gender}
          onChange={state.choose}
          savedPath={savedPath}
          hasPhoto={!!photoUrl}
          picking={picking}
          busy={busy}
          onChoosePhoto={() => void choosePhoto()}
          width={Math.min(window.width, SHEET_MAX_WIDTH) - space[5] * 2}
          bleed={space[5]}
        />
        {problem ? <Text variant="label" color="danger" accessibilityRole="alert">{problem}</Text> : null}
        <Button label={t.doneAvatar} fullWidth onPress={() => setOpen(false)} />
      </DynamicSheet>
    </View>
  );
}

/** One bar of skin tones: tap a tone, or keep the finger down and slide through them. */
function ToneSlider({ tone, disabled, onChange }: { tone: number; disabled: boolean; onChange(tone: number): void }) {
  const t = useMessages().account.profile;
  const [width, setWidth] = useState(0);
  const last = SKIN_TONES.length - 1;
  function pick(event: GestureResponderEvent) {
    if (disabled || !width) return;
    // The colours ignore touches, so this is measured from the bar itself.
    const next = Math.max(0, Math.min(last, Math.floor((event.nativeEvent.locationX / width) * SKIN_TONES.length)));
    if (next !== tone) onChange(next);
  }
  return (
    <View
      testID="setup-avatar-tones"
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t.skinTone}
      accessibilityValue={{ text: t.tones[tone] }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (disabled) return;
        const next = Math.max(0, Math.min(last, tone + (nativeEvent.actionName === "increment" ? 1 : -1)));
        if (next !== tone) onChange(next);
      }}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      onStartShouldSetResponder={() => !disabled}
      // Keeps the slide even when the finger wanders up or down.
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => { pick(event); return true; }}
      onResponderMove={pick}
      style={styles.track}
    >
      <View pointerEvents="none" style={styles.tones}>
        {SKIN_SWATCHES.map((color, index) => (
          <View key={color} style={[styles.tone, { backgroundColor: color }, index === 0 && styles.first, index === last && styles.last]}>
            {index === tone ? <View testID="setup-avatar-thumb" style={[styles.thumb, { backgroundColor: color }]} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 10, flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 14, borderWidth: 1.5, borderColor: c.sand, backgroundColor: c.paper, paddingHorizontal: 12, paddingVertical: 8 },
  pencil: { position: "absolute", right: -4, bottom: -2, width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: c.paper, backgroundColor: c.amber, alignItems: "center", justifyContent: "center" },
  side: { flex: 1 },
  note: { color: c.paperInk },
  // The bar is thin, its touch area is not.
  track: { height: 40, justifyContent: "center" },
  tones: { flexDirection: "row", height: 16 },
  tone: { flex: 1, alignItems: "center", justifyContent: "center" },
  first: { borderTopLeftRadius: 8, borderBottomLeftRadius: 8 },
  last: { borderTopRightRadius: 8, borderBottomRightRadius: 8 },
  thumb: { width: 28, height: 28, borderRadius: 14, borderWidth: 3, borderColor: c.paperInk },
  preview: { alignItems: "center" },
});
