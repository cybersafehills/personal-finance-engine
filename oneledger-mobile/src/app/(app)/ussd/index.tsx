import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, Card, EmptyState, Screen, ScreenHeader, SelectField, SkeletonRows, Text, TextField } from "@/components/ds";
import { DirectoryPreferences } from "@/features/ussd/DirectoryPreferences";
import { filterDirectory } from "@/features/ussd/directory";
import { pinFeatured } from "@/features/ussd/featured";
import { ProviderLogo } from "@/features/ussd/ProviderLogo";
import { UssdRow } from "@/features/ussd/UssdRow";
import { getFavouriteIds, getFavourites, getDirectorySnapshot, getUsedServices, toggleFavourite } from "@/features/ussd/queries";
import { CATEGORY_LABELS, DIRECTORY_CATEGORIES, type DirectoryCategory, type ServiceCodeListItem } from "@/features/ussd/types";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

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
  // Favourites first, then recent and frequent ones not already shown: one short list, so
  // the full directory stays near the top instead of under three stacked sections.
  const quick = uniqueById([...(data?.favourites ?? []), ...(data?.recent ?? []), ...(data?.frequent ?? [])]).slice(0, 4);
  const codes = filterDirectory(data?.codes ?? [], { query, category: category ?? undefined, providerSlug: providerSlug ?? undefined });
  const providers = [...new Map((data?.codes ?? []).filter(c => c.providerSlug).map(c => [c.providerSlug!, c.provider])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));
  const categoryOptions = DIRECTORY_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }));
  const providerOptions = providers.map(([slug, name]) => ({ value: slug, label: name }));
  const activeFilters = (category !== null ? 1 : 0) + (providerSlug !== null ? 1 : 0);
  function reset() { setQuery(""); setCategory(null); setProviderSlug(null); }
  const offline = data?.cachedAt != null;

  return (
    <Screen>
      <ScreenHeader guideId="ussd-page" title={params.title || "USSD directory"} subtitle="USSD codes for Mobile Money, banking and government services in Rwanda." />

      <Card style={styles.filters}>
        <TextField label="Search" value={query} onChangeText={setQuery} placeholder="Name, service or code" autoCapitalize="none" returnKeyType="search" />
        <View style={styles.selects}>
          <View style={styles.select}>
            <SelectField label="Category" allLabel="All categories" options={categoryOptions} value={category} onChange={(v) => setCategory(v as DirectoryCategory | null)} />
          </View>
          {providers.length > 0 ? (
            <View style={styles.select}>
              <SelectField
                label="Provider"
                allLabel="All providers"
                options={providerOptions}
                value={providerSlug}
                onChange={setProviderSlug}
                renderLeading={(o) => <ProviderLogo slug={o.value} name={o.label} size={32} />}
              />
            </View>
          ) : null}
        </View>
        {filtered ? (
          <View style={styles.resetRow}>
            <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite">
              {activeFilters > 0 ? `${activeFilters} ${activeFilters === 1 ? "filter" : "filters"} on` : "Searching"}
            </Text>
            <Button label="Reset" size="sm" variant="ghost" onPress={reset} />
          </View>
        ) : null}
      </Card>

      {offline ? <Card><Text accessibilityRole="alert">{data?.codes.length ? `Offline directory · saved ${new Date(data.cachedAt!).toLocaleTimeString()}. Connect to recheck availability and open a service. This copy expires after 15 minutes.` : "No unexpired offline directory is saved on this device. Reconnect to load services."}</Text><Button label="Reconnect" variant="secondary" onPress={refresh} /></Card> : null}
      {!offline && !filtered ? <DirectoryPreferences part="arrange" favourites={data?.favourites ?? []} refresh={refresh} /> : null}

      {loading && !data ? (
        <SkeletonRows count={6} rowHeight={68} label="Loading services" />
      ) : error && !data ? (
        <EmptyState title={error} action={<Button label="Try again" variant="secondary" onPress={refresh} />} />
      ) : data ? (
        <>
          {!filtered && quick.length > 0 ? <Section title="Quick access" codes={quick} favouriteIds={favouriteIds} onStar={star} /> : null}
          {codes.length === 0 ? (
            <EmptyState
              title={filtered ? "No matching services" : offline ? "Connect to load services" : "The directory is empty"}
              description={filtered ? "Try a different search term, or clear the filters." : "No published services yet. Check back soon."}
              action={filtered ? <Button label="Clear filters" variant="secondary" onPress={reset} /> : undefined}
            />
          ) : (
            <Section
              title={!filtered && quick.length > 0 ? "All services" : `${codes.length} ${codes.length === 1 ? "service" : "services"}`}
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
  selects: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  select: { flexGrow: 1, flexBasis: 150, minWidth: 0 },
  resetRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});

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
  return (
    <View style={{ gap: space[2] }}>
      {title ? (
        <Text variant="bodyStrong" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <Card style={{ paddingVertical: 0 }}>
        {codes.map((code, index) => (
          <UssdRow key={code.id} code={code} first={index === 0} favourite={favouriteIds.has(code.id)} readOnly={readOnly} onStar={onStar} />
        ))}
      </Card>
    </View>
  );
}

function uniqueById(list: ServiceCodeListItem[]): ServiceCodeListItem[] {
  const seen = new Set<string>();
  return list.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}
