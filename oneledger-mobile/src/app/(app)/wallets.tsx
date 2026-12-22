import { router } from "expo-router";
import { useCallback } from "react";
import { fetchWallets } from "@/api/mobile-api";
import { Button, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import { WalletList } from "@/features/wallets/WalletList";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";

export default function Wallets() {
  const { activeId } = useActiveSpace();
  // Keyed by Space: switching drops the old list instead of showing it while the new one loads.
  return <WalletsInSpace key={activeId ?? "none"} />;
}

function WalletsInSpace() {
  const load = useCallback(() => fetchWallets(), []);
  const { data, loading, error, refresh } = useQuery(load, { refreshIntervalMs: 60000 });
  const all = useMessages();
  const m = all.spaces;
  const t = m.wallets.screen;
  return <Screen><ScreenHeader title={t.title} subtitle={t.subtitle} guideId="page-wallets" />
    <GuideSuggestion id="wallets" enabled={data?.ok === true} />
    {data?.ok ? <>
      {error ? <Text variant="caption" color="attention">{t.refreshFailed}</Text> : null}
      {data.wallets.length ? <WalletList wallets={data.wallets} /> : <EmptyState title={t.noneTitle} description={all.balance.noWalletsBody} action={<Button label={all.balance.addWallet} onPress={() => router.push("/set-balance")} />} />}
    </> : error || data ? <EmptyState title={error ?? (data && !data.ok ? m.bearer(data.message) : t.unavailable)} action={<Button label={t.tryAgain} onPress={refresh} />} />
      : <Text color="textMuted">{loading ? t.loading : t.unavailable}</Text>}
  </Screen>;
}
