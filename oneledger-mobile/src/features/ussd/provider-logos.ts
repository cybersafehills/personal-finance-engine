import type { ImageSourcePropType } from "react-native";
import { useEffect, useState } from "react";

import { supabase } from "@/api/supabase";

// Provider logos for the USSD directory and everywhere a provider is shown.
//
// Three layers, first match wins, and a deterministic monogram tile (ProviderLogo)
// when none applies, so a row is never blank and never shows a broken image:
//   1. BUNDLED_PROVIDER_LOGOS: files shipped inside the app, keyed by provider slug.
//   2. service_providers.logo_path: an object in the public `provider-logos` Storage
//      bucket (migration 20270311000300). Only that bucket on OUR Supabase project is
//      ever loaded; a path that does not match the strict pattern is dropped, so a
//      provider row can never point the app at an arbitrary third-party host.
//   3. The monogram.
// No company marks are bundled here: the owner supplies them (docs/ui-fixes-2026-12.md).

/** Provider slug -> bundled image, e.g. `mtn: require("../../../assets/providers/mtn.png")`. Empty until the owner supplies files. */
export const BUNDLED_PROVIDER_LOGOS: Record<string, ImageSourcePropType> = {};

export const PROVIDER_LOGO_BUCKET = "provider-logos";
const LOGO_PATH = /^[a-z0-9][a-z0-9-]{0,62}\.(png|jpg|webp)$/;

export function providerLogoUrl(path: unknown, base: string | undefined = process.env.EXPO_PUBLIC_SUPABASE_URL): string | undefined {
  if (!base || typeof path !== "string" || !LOGO_PATH.test(path)) return undefined;
  return `${base.replace(/\/+$/, "")}/storage/v1/object/public/${PROVIDER_LOGO_BUCKET}/${path}`;
}

let cache: Record<string, string> | null = null;
let inflight: Promise<Record<string, string>> | null = null;

/** slug -> logo URL for the providers that have one. Never throws: a missing column or a failed read just means no remote logos. */
export async function getProviderLogos(): Promise<Record<string, string>> {
  if (cache) return cache;
  if (!supabase) return {};
  inflight ??= (async () => {
    try {
      const { data, error } = await supabase!.from("service_providers").select("slug, logo_path");
      if (error) return {};
      const logos: Record<string, string> = {};
      for (const row of (data ?? []) as { slug?: string; logo_path?: string | null }[]) {
        const url = row.slug ? providerLogoUrl(row.logo_path) : undefined;
        if (row.slug && url) logos[row.slug] = url;
      }
      cache = logos;
      return logos;
    } catch {
      return {};
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** For tests and sign-out. */
export function resetProviderLogoCache(): void { cache = null; inflight = null; }

export function useProviderLogos(): Record<string, string> {
  const [logos, setLogos] = useState<Record<string, string>>(cache ?? {});
  useEffect(() => {
    let live = true;
    void getProviderLogos().then((next) => { if (live) setLogos(next); });
    return () => { live = false; };
  }, []);
  return logos;
}
