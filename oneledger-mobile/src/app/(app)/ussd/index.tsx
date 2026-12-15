import Feather from "@expo/vector-icons/Feather";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, Chip, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { DirectoryPreferences } from "@/features/ussd/DirectoryPreferences";
import { ChosenProvider, ProviderPicker } from "@/features/ussd/ProviderPicker";
import { filterDirectory } from "@/features/ussd/directory";
import { pinFeatured } from "@/features/ussd/featured";
import { getFavouriteIds, getFavourites, getDirectorySnapshot, getUsedServices, toggleFavourite } from "@/features/ussd/queries";
import { CATEGORY_LABELS, DIRECTORY_CATEGORIES, type DirectoryCategory, type ServiceCodeListItem } from "@/features/ussd/types";
import { useQuery } from "@/hooks/useQuery";
import { MIN_TOUCH_TARGET, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { serviceLogo } from "../../../../../web/shared/institutions";

// The USSD directory, as on the web's /pay/ussd: codes for Mobile
// Money, banking and government services, searchable, with starred favourites.
// Nothing here dials or pays anything; a code opens its own page.
export default function UssdDirectory() {
  // The Pay sheet opens this on a category ("Buy airtime or data" -> airtime_data).
  const params = useLocalSearchParams<{ category?: string; title?: string }>();
  const initial = (DIRECTORY_CATEGORIES as readonly string[]).includes(params.category ?? "")
    ? (params.category as DirectoryCategory)
    : null;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<DirectoryCategory | null>(initial);
  const [providerSlug, setProviderSlug] = useState<string | null>(null);
  const filtered = query.trim() !== "" || category !== null || providerSlug !== null;

  const load = useCallback(async () => {
    const snapshot = await getDirectorySnapshot();
    // The offline snapshot contains public entries only. No private history or
    // favourites are fetched while browsing it, and no offline writes are queued.
    if (snapshot.cachedAt !== null) return { ...snapshot, favourites: [] as ServiceCodeListItem[], favouriteIds: new Set<string>(), recent: [] as ServiceCodeListItem[], frequent: [] as ServiceCodeListItem[] };
    const [favourites, favouriteIds, used] = await Promise.all([
      getFavourites(), getFavouriteIds(), getUsedServices(),
    ]);
    return { ...snapshot, favourites, favouriteIds, ...used };
  }, []);
  const { data, loading, error, refresh } = useQuery(load, { refreshIntervalMs: 30_000 });
  const [toggling, setToggling] = useState<string | null>(null);

  async function star(code: ServiceCodeListItem, isFavourite: boolean) {
    if (toggling) return;
    setToggling(code.id);
    try {
      await toggleFavourite(code.id, isFavourite);
    } catch {
      // Leave the star as it was; the reload below shows the truth.
    }
    setToggling(null);
    refresh();
  }

  const favouriteIds = data?.favouriteIds ?? new Set<string>();
  const codes = filterDirectory(data?.codes ?? [], { query, category: category ?? undefined, providerSlug: providerSlug ?? undefined });
  const providersOf = (list: ServiceCodeListItem[]) =>
    [...new Map(list.filter((c) => c.providerSlug).map((c) => [c.providerSlug!, c.provider])).entries()].map(([slug, name]) => ({ slug, name }));
  const chosen = providersOf(data?.codes ?? []).find((p) => p.slug === providerSlug);
  // Only providers with something to show in the chosen category.
  const providers = providersOf(filterDirectory(data?.codes ?? [], { category: category ?? undefined }));
  const offline = data?.cachedAt != null;

  return (
    <Screen>
      <ScreenHeader guideId="ussd-page" title={params.title || "USSD directory"} subtitle="USSD codes for Mobile Money, banking and government services in Rwanda." />

      <TextField label="Search" value={query} onChangeText={setQuery} placeholder="Name, service or code" autoCapitalize="none" returnKeyType="search" />

      {chosen
        ? <ChosenProvider provider={chosen} count={codes.length} onClear={() => setProviderSlug(null)} />
        : <ProviderPicker providers={providers} onPick={setProviderSlug} />}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
        <Chip label="All" selected={category === null} onPress={() => setCategory(null)} />
        {DIRECTORY_CATEGORIES.map((c) => (
          <Chip key={c} label={CATEGORY_LABELS[c]} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />
        ))}
      </ScrollView>

      {offline ? <Card><Text accessibilityRole="alert">{data?.codes.length ? `Offline directory · saved ${new Date(data.cachedAt!).toLocaleTimeString()}. Connect to recheck availability and open a service. This copy expires after 15 minutes.` : "No unexpired offline directory is saved on this device. Reconnect to load services."}</Text><Button label="Reconnect" variant="secondary" onPress={refresh} /></Card> : null}
      {!offline ? <DirectoryPreferences favourites={data?.favourites ?? []} refresh={refresh} /> : null}

      {loading && !data ? (
        <Text variant="label" color="textMuted">
          Loading…
        </Text>
      ) : error && !data ? (
        <EmptyState title={error} action={<Button label="Try again" variant="secondary" onPress={refresh} />} />
      ) : data ? (
        <>
          {!filtered && data.favourites.length > 0 ? (
            <Section title="Favourites" codes={data.favourites} favouriteIds={favouriteIds} onStar={star} />
          ) : null}
          {!filtered && data.recent.length > 0 ? <Section title="Recently used" codes={data.recent} favouriteIds={favouriteIds} onStar={star} /> : null}
          {!filtered && data.frequent.length > 0 ? <Section title="Frequently used" codes={data.frequent} favouriteIds={favouriteIds} onStar={star} /> : null}
          {codes.length === 0 ? (
            <EmptyState
              title={filtered ? "No matching services" : offline ? "Connect to load services" : "The directory is empty"}
              description={filtered ? "Try a different search term, or clear the filters." : "No published services yet. Check back soon."}
            />
          ) : (
            <Section
              title={!filtered && data.favourites.length > 0 ? "All services" : null}
              codes={pinFeatured(codes)}
              readOnly={offline}
              favouriteIds={favouriteIds}
              onStar={star}
            />
          )}
        </>
      ) : null}
    </Screen>
  );
}

function Section({
  title,
  codes,
  favouriteIds,
  onStar,
  readOnly = false,
}: {
  title: string | null;
  codes: ServiceCodeListItem[];
  favouriteIds: Set<string>;
  readOnly?: boolean;
  onStar: (code: ServiceCodeListItem, isFavourite: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: space[2] }}>
      {title ? (
        <Text variant="bodyStrong" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <Card style={{ paddingVertical: 0 }}>
        {codes.map((code, index) => {
          const isFavourite = favouriteIds.has(code.id);
          return (
            <View
              key={code.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: colors.borderSubtle,
              }}
            >
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={code.name}
                disabled={readOnly}
                accessibilityState={{ disabled: readOnly }}
                onPress={() => router.push({ pathname: "/ussd/[slug]", params: { slug: code.slug } })}
                style={{ flex: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3] }}
              >
                <ProviderLogo logo={serviceLogo(code.providerSlug, code.category)} name={code.provider} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
                  <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                    {code.name}
                  </Text>
                </View>
                <Text variant="caption" color="textMuted">
                  {`${code.template} · ${code.provider} · ${CATEGORY_LABELS[code.category] ?? ""}`}
                </Text>
                </View>
              </Pressable>
              {!readOnly ? <Pressable
                accessibilityRole="button"
                accessibilityLabel={isFavourite ? `Remove ${code.name} from favourites` : `Add ${code.name} to favourites`}
                accessibilityState={{ selected: isFavourite }}
                onPress={() => onStar(code, isFavourite)}
                style={{ width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: "center", justifyContent: "center" }}
              >
                <Feather name="star" size={20} color={isFavourite ? colors.accent : colors.textMuted} />
              </Pressable> : null}
            </View>
          );
        })}
      </Card>
    </View>
  );
}
