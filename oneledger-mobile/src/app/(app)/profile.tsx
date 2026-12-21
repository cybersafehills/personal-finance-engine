import Feather from "@expo/vector-icons/Feather";
import { router, Stack } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { Button, Chip, PressableScale, Screen, Text, TextField } from "@/components/ds";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { Avatar } from "@/features/profile/Avatar";
import { AvatarPicker, describeAvatar } from "@/features/profile/AvatarPicker";
import { LanguageSwitch } from "@/features/profile/LanguageSwitch";
import { saveGender, type Gender } from "@/features/profile/gender";
import { avatarForGender, type Avatar as AvatarValue, type Profile } from "@/features/profile/model";
import { pickProfilePhoto } from "@/features/profile/photo-picker";
import { useProfile } from "@/features/profile/ProfileProvider";
import { SAVED_MESSAGE_MS, SaveFooter } from "@/features/profile/SaveFooter";
import { saveProfile } from "@/features/profile/service";
import { MenuGroup, MenuRow, SignOutRow } from "@/features/settings/MenuUI";
import { StopSharingCard } from "@/features/transfer-photos/StopSharingCard";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

/** Side padding of a menu group's rows; the fields and the picker line up with them. */
const INSET = 18;
const SCREEN_MAX_WIDTH = 480;

export default function ProfileScreen() {
  const state = useProfile();
  const t = useMessages().account.profile;
  if (state?.profile) return <ProfileEditor key={state.profile.id} profile={state.profile} refresh={state.refresh} />;
  return (
    <ProfileFrame>
      <GuideAnchor id="profile-page">
        <MenuGroup>
          <GroupBody>
            <Text>{state?.error || t.loading}</Text>
            {state?.error ? <Button label={t.tryAgain} fullWidth onPress={() => void state.refresh()} /> : null}
          </GroupBody>
        </MenuGroup>
      </GuideAnchor>
    </ProfileFrame>
  );
}

const sameAvatar = (a: AvatarValue, b: AvatarValue) => a.kind === b.kind && a.color === b.color && a.sticker === b.sticker && a.path === b.path;

export function ProfileEditor({ profile, refresh }: { profile: Profile; refresh(): Promise<void> }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useMessages().account.profile;
  const window = useWindowDimensions();
  const [first, setFirst] = useState(profile.firstName || (profile.name.includes("@") ? "" : profile.name.split(" ")[0]));
  const [last, setLast] = useState(profile.lastName || (profile.firstName ? "" : profile.name.includes("@") ? "" : profile.name.split(" ").slice(1).join(" ")));
  const [avatar, setAvatar] = useState<AvatarValue>(profile.avatar);
  const [photo, setPhoto] = useState<{ uri: string; base64: string } | null>(null);
  const [gender, setGender] = useState<Gender | null>(profile.gender ?? null);
  const [saved, setSaved] = useState({ first, last, avatar, gender });
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  // A success is kept as a flag, so its sentence follows the chosen language.
  const [outcome, setMessage] = useState<"saved" | string | null>(null);
  const message = outcome === "saved" ? t.saved : outcome;
  // The choices stay folded away until asked for, so the page opens short.
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [measured, setMeasured] = useState<number | null>(null);
  const saving = useRef(false);

  const name = [first, last].filter(Boolean).join(" ") || profile.name;
  const photoUrl = photo?.uri ?? profile.photoUrl;
  const changed = first !== saved.first || last !== saved.last || gender !== saved.gender || !sameAvatar(avatar, saved.avatar) || (avatar.kind === "photo" && !!photo);
  const succeeded = outcome === "saved";
  // Good news clears itself; an error stays until something changes.
  useEffect(() => {
    if (!succeeded) return;
    const timer = setTimeout(() => setMessage(null), SAVED_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [succeeded]);

  // The same sum the layout does, so the first frame is already right; then the real measurement.
  const width = measured ?? Math.min(window.width, SCREEN_MAX_WIDTH) - space[4] * 2 - INSET * 2;

  async function choosePhoto() {
    setPicking(true);
    setMessage(null);
    try {
      const next = await pickProfilePhoto();
      if (next) {
        setPhoto(next);
        setAvatar({ ...avatar, kind: "photo", path: null, sticker: null });
      }
    } catch {
      setMessage(t.photoFailed);
    } finally {
      setPicking(false);
    }
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage(null);
    try {
      if (gender !== saved.gender) {
        await saveGender(profile.id, gender);
        setSaved((now) => ({ ...now, gender }));
      }
      const next = await saveProfile(profile.id, first, last, avatar, avatar.kind === "photo" ? (photo?.base64 ?? null) : null);
      await refresh();
      setAvatar(next);
      setSaved({ first, last, avatar: next, gender });
      setPhoto(null);
      setMessage("saved");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t.saveFailed);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  // Floats beside Pay while there is something to save or report, so Save is in reach from any
  // part of the page and stays well away from Sign out.
  const footer = changed || busy || message ? (
    <SaveFooter label={t.save} message={message} succeeded={succeeded} showSave={changed || busy} busy={busy} disabled={picking} onSave={() => void save()} />
  ) : undefined;

  return (
    <ProfileFrame footer={footer}>
      <GuideAnchor id="profile-page">
        <View style={styles.hero}>
          <View accessible accessibilityRole="image" accessibilityLabel={describeAvatar(avatar, !!photoUrl)} style={styles.ring}>
            <Avatar name={name} size={112} avatar={avatar} photoUrl={photoUrl} />
          </View>
          <View style={styles.identity}>
            <Text variant="title" color="menuText" accessibilityRole="header" style={styles.centered}>{name}</Text>
            {name !== profile.email ? <Text selectable color="menuMuted" style={styles.centered}>{profile.email}</Text> : null}
          </View>
        </View>
      </GuideAnchor>

      <LanguageSwitch profile={profile} refresh={refresh} />

      <MenuGroup
        title={t.makeItYours}
        footer={editingAvatar ? `${t.avatarFooter}${avatar.kind === "photo" || profile.avatar.kind === "photo" ? t.photoFooter : ""}` : undefined}
      >
        <PressableScale accessibilityRole="button" accessibilityState={{ expanded: editingAvatar }} onPress={() => setEditingAvatar((open) => !open)} style={styles.disclosure}>
          <Text variant="bodyStrong" color="menuText">{editingAvatar ? t.doneAvatar : t.changeAvatar}</Text>
          <Feather name={editingAvatar ? "chevron-up" : "chevron-down"} size={20} color={colors.menuMuted} />
        </PressableScale>
        {editingAvatar ? <GroupBody onWidth={setMeasured}>
          <AvatarPicker
            avatar={avatar}
            gender={gender}
            onChange={(next) => { setAvatar(next); setMessage(null); }}
            savedPath={profile.avatar.path}
            hasPhoto={!!(photo || profile.avatar.path)}
            picking={picking}
            busy={busy}
            onChoosePhoto={() => void choosePhoto()}
            width={width}
            bleed={INSET}
          />
        </GroupBody> : null}
      </MenuGroup>

      <MenuGroup title={t.personal}>
        <GroupBody>
          <TextField label={t.firstName} value={first} onChangeText={(v) => { setFirst(v); setMessage(null); }} maxLength={80} autoComplete="given-name" />
          <TextField label={t.lastName} value={last} onChangeText={(v) => { setLast(v); setMessage(null); }} maxLength={80} autoComplete="family-name" />
          <View style={styles.gender}>
            <Text variant="label" color="textSecondary">{t.gender}</Text>
            <View style={styles.genderChoices}>
              {(["male", "female"] as const).map((value) => (
                <Chip key={value} label={t.genders[value]} selected={gender === value} onPress={() => {
                  // A second tap takes the answer back: it is optional.
                  const next = gender === value ? null : value;
                  setAvatar((now) => avatarForGender(now, profile.id, gender, next));
                  setGender(next);
                  setMessage(null);
                }} />
              ))}
            </View>
            <Text variant="caption" color="menuMuted">{t.genderHelp}</Text>
          </View>
        </GroupBody>
      </MenuGroup>

      <MenuGroup title={t.regionGroup}>
        <MenuRow
          label={t.regional}
          valueBelow
          value={[profile.country, profile.currency].filter(Boolean).join(" · ") || undefined}
          icon="globe"
          role="link"
          onPress={() => router.push("/regional-preferences")}
        />
        <MenuRow label={t.appLock} icon="lock" onPress={() => router.push("/security")} />
        <MenuRow label={t.settings} icon="settings" onPress={() => router.push("/settings")} />
      </MenuGroup>

      <StopSharingCard key={profile.avatar.kind} />

      <View style={styles.signOut}>
        <SignOutRow title={null} />
      </View>
    </ProfileFrame>
  );
}

function ProfileFrame({ footer, children }: { footer?: ReactNode; children: ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useMessages().account.profile;
  return (
    <Screen backgroundColor={colors.menuCanvas} contentStyle={styles.content} footer={footer}>
      <Stack.Screen options={{ title: t.title, headerStyle: { backgroundColor: colors.menuCanvas } }} />
      {children}
    </Screen>
  );
}

/** Free-form content inside a menu group, lined up with the group's title and rows. */
function GroupBody({ children, onWidth }: { children: ReactNode; onWidth?: (width: number) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.body}>
      <View testID={onWidth ? "picker-width" : undefined} style={styles.fields} onLayout={onWidth ? ({ nativeEvent }) => { if (nativeEvent.layout.width > 0) onWidth(nativeEvent.layout.width); } : undefined}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  content: { gap: space[4] },
  hero: { alignItems: "center", gap: space[3], paddingTop: space[2], paddingBottom: space[1] },
  ring: { padding: space[1], borderRadius: radii.pill, backgroundColor: colors.surface },
  identity: { alignSelf: "stretch", gap: space[1] },
  centered: { textAlign: "center" },
  disclosure: { minHeight: MIN_TOUCH_TARGET + space[2], flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: INSET },
  body: { paddingHorizontal: INSET, paddingTop: space[3], paddingBottom: INSET },
  fields: { gap: space[4] },
  gender: { gap: space[2] },
  genderChoices: { flexDirection: "row", gap: space[2] },
  signOut: { marginTop: space[2] },
}));
