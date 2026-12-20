import { useCallback, useState } from "react";
import { View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { space as spacing } from "@/theme/tokens";
import { loadHouseholdSources, updateHouseholdShare, type HouseholdSource, type ShareStatus } from "./source-sharing";
import type { Space } from "./spaces";

export function HouseholdSharing({ space }: { space: Space }) {
  const { session } = useSession();
  const userId = session?.user.id;
  const [open, setOpen] = useState(false);
  const load = useCallback(
    () => open && userId ? loadHouseholdSources(userId, space.id) : Promise.resolve([]),
    [open, space.id, userId],
  );
  const query = useQuery(load, open ? "sharing" : "closed");
  const t = useMessages().spaces.spaces.sharing;
  return (
    <View style={{ gap: spacing[2] }}>
      <Button label={open ? t.hide : t.manage} variant="secondary" onPress={() => setOpen(!open)} />
      {open && query.error ? (
        <Card>
          <Text accessibilityRole="alert">{t.loadFailed}</Text>
          <Button label={t.tryAgain} onPress={query.refresh} />
        </Card>
      ) : null}
      {open && !query.data && !query.error ? <Text>{t.loading}</Text> : null}
      {open && query.data?.length === 0 ? <Text>{t.none}</Text> : null}
      {open && query.data?.map((source) => <SourceCard key={source.id} source={source} space={space} onSaved={query.refresh} />)}
    </View>
  );
}

type Change = { label: string; action: { mode: "share_account" } | { status: ShareStatus } };

function SourceCard({ source, space, onSaved }: { source: HouseholdSource; space: Space; onSaved(): void }) {
  const [change, setChange] = useState<Change | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = useMessages().spaces.spaces.sharing;
  const { link } = source;
  const canStart = ["owner", "admin", "member"].includes(space.role);
  const modeLabel = link?.visibility_mode === "share_account" ? t.modeAccount : t.modeExisting;
  const status = link?.status;

  async function save() {
    if (!change || busy) return;
    setBusy(true);
    setFailed(false);
    const saved = await updateHouseholdShare(space.id, source.id, change.action);
    setBusy(false);
    if (saved) {
      setChange(null);
      onSaved();
    } else {
      setFailed(true);
    }
  }

  return (
    <Card style={{ gap: spacing[2] }}>
      <Text variant="bodyStrong">{source.display_name} · {source.currency}</Text>
      <Text>{status === "active" ? modeLabel : status === "paused" ? t.paused(modeLabel) : t.private}</Text>
      {change ? (
        <>
          <Text>{t.question(change.label, source.display_name, space.name)}</Text>
          {("mode" in change.action || ("status" in change.action && change.action.status === "active"))
            ? <Text>{t.offlineNote}</Text>
            : <Text>{t.revokeNote}</Text>}
          {failed ? <Text accessibilityRole="alert">{t.changeFailed}</Text> : null}
          <Button label={t.confirm} loading={busy} onPress={save} />
          <Button label={t.cancel} variant="ghost" disabled={busy} onPress={() => { setChange(null); setFailed(false); }} />
        </>
      ) : status === "active" || status === "paused" ? (
        <>
          {status === "active" || (canStart && link?.visibility_mode === "share_account") ? (
            <Button label={status === "active" ? t.pause : t.resume} variant="secondary"
              onPress={() => setChange(status === "active"
                ? { label: t.pause, action: { status: "paused" } }
                : { label: t.resumeMode(modeLabel), action: { status: "active" } })} />
          ) : null}
          <Button label={t.stop} variant="ghost" onPress={() => setChange({ label: t.stop, action: { status: "revoked" } })} />
        </>
      ) : canStart ? (
        <Button label={t.shareAll} variant="secondary" onPress={() => setChange({ label: t.shareAll, action: { mode: "share_account" } })} />
      ) : null}
    </Card>
  );
}
