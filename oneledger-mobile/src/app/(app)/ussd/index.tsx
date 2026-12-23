import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, Card, EmptyState, Screen, ScreenHeader, SelectField, SkeletonRows, Text, TextField } from "@/components/ds";
import { DirectoryPreferences } from "@/features/ussd/DirectoryPreferences";
import { ChosenProvider, ProviderPicker } from "@/features/ussd/ProviderPicker";
import { filterDirectory } from "@/features/ussd/directory";
import { pinFeatured } from "@/features/ussd/featured";
import { UssdRow } from "@/features/ussd/UssdRow";
import { getFavouriteIds, getFavourites, getDirectorySnapshot, getUsedServices, toggleFavourite } from "@/features/ussd/queries";
import { categoryLabel, DIRECTORY_CATEGORIES, type DirectoryCategory, type ServiceCodeListItem } from "@/features/ussd/types";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";

// The USSD directory, as on the web's /pay/ussd: codes for Mobile
// Money, banking and government services, searchable, with starred favourites.
// Nothing here dials or pays anything; a code opens its own page.
export default function UssdDirectory() {
  const m = useMessages();
  const words = m.connect.ussd;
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
    // The offline copy holds the public directory only: no history or favourites
    // are read while using it, and stars wait for a connection.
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
  // Favourites first, then recent and frequent ones not already shown: one short list, so
  // the full directory stays near the top instead of under three stacked sections.
  const quick = uniqueById([...(data?.favourites ?? []), ...(data?.recent ?? []), ...(data?.frequent ?? [])]).slice(0, 4);
  const codes = filterDirectory(data?.codes ?? [], { query, category: category ?? undefined, providerSlug: providerSlug ?? undefined });
  const providersOf = (list: ServiceCodeListItem[]) =>
    [...new Map(list.filter((c) => c.providerSlug).map((c) => [c.providerSlug!, c.provider])).entries()].map(([slug, name]) => ({ slug, name }));
  const chosen = providersOf(data?.codes ?? []).find((p) => p.slug === providerSlug);
  // Only providers with something to show in the chosen category.
  const providers = providersOf(filterDirectory(data?.codes ?? [], { category: category ?? undefined }));
  const categoryOptions = DIRECTORY_CATEGORIES.map((c) => ({ value: c, label: categoryLabel(c)! }));
  const activeFilters = (category !== null ? 1 : 0) + (providerSlug !== null ? 1 : 0);
  function reset() { setQuery(""); setCategory(null); setProviderSlug(null); }
  const offline = data?.cachedAt != null;

  return (
    <Screen>
      <ScreenHeader guideId="ussd-page" title={params.title || words.directoryTitle} subtitle={words.directorySubtitle} />

      <Card style={styles.filters}>
        <TextField label={m.common.search} value={query} onChangeText={setQuery} placeholder={words.searchPlaceholder} autoCapitalize="none" returnKeyType="search" />
        <SelectField label={words.category} allLabel={words.allCategories} options={categoryOptions} value={category} onChange={(v) => setCategory(v as DirectoryCategory | null)} />
        {filtered ? (
          <View style={styles.resetRow}>
            <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite">
              {activeFilters > 0 ? words.filtersOn(activeFilters) : words.searching}
            </Text>
            <Button label={words.reset} size="sm" variant="ghost" onPress={reset} />
          </View>
        ) : null}
      </Card>

      {chosen
        ? <ChosenProvider provider={chosen} count={codes.length} onClear={() => setProviderSlug(null)} />
        : <ProviderPicker providers={providers} onPick={setProviderSlug} />}

      {offline ? <Card><Text accessibilityRole="alert">{data?.codes.length ? words.offlineSaved(formatDateTime(new Date(data.cachedAt!).toISOString())) : words.offlineEmpty}</Text><Button label={words.reconnect} variant="secondary" onPress={refresh} /></Card> : null}
      {!offline && !filtered ? <DirectoryPreferences part="arrange" favourites={data?.favourites ?? []} refresh={refresh} /> : null}

      {loading && !data ? (
        <SkeletonRows count={6} rowHeight={68} label={words.loadingServices} />
      ) : error && !data ? (
        <EmptyState title={words.loadFailed} action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data ? (
        <>
          {!filtered && quick.length > 0 ? <Section title={words.quickAccess} codes={quick} favouriteIds={favouriteIds} onStar={star} /> : null}
          {codes.length === 0 ? (
            <EmptyState
              title={filtered ? words.noMatch : offline ? words.connectToLoad : words.empty}
              description={filtered ? words.noMatchHint : words.emptyHint}
              action={filtered ? <Button label={words.clearFilters} variant="secondary" onPress={reset} /> : undefined}
            />
          ) : (
            <Section
              title={!filtered && quick.length > 0 ? words.allServices : words.services(codes.length)}
              codes={pinFeatured(codes)}
              readOnly={offline}
              favouriteIds={favouriteIds}
              onStar={star}
            />
          )}
        </>
      ) : null}
      {!offline ? <DirectoryPreferences part="request" favourites={data?.favourites ?? []} refresh={refresh} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { gap: space[3] },
  resetRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});

/** Rows drawn at once, so a long directory still opens quickly. */
const ROWS = 60;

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
  const more = useMessages().connect.ussd.showMore;
  const [shown, setShown] = useState(ROWS);
  return (
    <View style={{ gap: space[2] }}>
      {title ? (
        <Text variant="bodyStrong" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <Card style={{ paddingVertical: 0 }}>
        {codes.slice(0, shown).map((code, index) => (
          <UssdRow key={code.id} code={code} first={index === 0} favourite={favouriteIds.has(code.id)} readOnly={readOnly} onStar={onStar} />
        ))}
      </Card>
      {codes.length > shown ? <Button label={more} variant="secondary" onPress={() => setShown(shown + ROWS)} /> : null}
    </View>
  );
}

function uniqueById(list: ServiceCodeListItem[]): ServiceCodeListItem[] {
  const seen = new Set<string>();
  return list.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}
