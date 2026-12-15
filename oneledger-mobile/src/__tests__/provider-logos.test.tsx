import { readdirSync, readFileSync } from "fs";
import { join } from "path";

import { fireEvent, render, screen } from "@testing-library/react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { PROVIDER_LOGOS } from "@/components/brand/provider-logos";
import { ChosenProvider, ProviderPicker } from "@/features/ussd/ProviderPicker";
import { BankPicker } from "@/features/wallets/BankPicker";

import { INSTITUTION_KEYS, providerLogo } from "../../../web/shared/institutions";

const hidden = { includeHiddenElements: true };

const REPO = join(__dirname, "../../..");

it("has artwork for every institution, in both apps, and no spare files", () => {
  expect(Object.keys(PROVIDER_LOGOS).sort()).toEqual([...INSTITUTION_KEYS].sort());
  for (const dir of ["web/public/brand/providers", "oneledger-mobile/assets/providers"]) {
    expect(readdirSync(join(REPO, dir)).filter((f) => f.endsWith(".png")).sort()).toEqual(INSTITUTION_KEYS.map((k) => `${k}.png`).sort());
  }
});

it("has a logo for every provider seeded in the directory", () => {
  const sql = (name: string) => readFileSync(join(REPO, `supabase/migrations/${name}.sql`), "utf8");
  const slugs = [
    ...sql("20260906000100_phase_m_ussd_seed").matchAll(/^ {2}\('a0000000[^']*', '([a-z0-9-]+)'/gm),
    ...sql("20260909000400_phase_p_ekash_bank_routes").matchAll(/^ {4}\('([a-z0-9-]+)',\s+'[^']+',\s+'(?:mno|bank|mfi|aggregator)'/gm),
  ].map((m) => m[1]);
  expect(slugs.length).toBeGreaterThanOrEqual(22);
  expect(slugs.filter((slug) => !providerLogo(slug))).toEqual([]);
});

describe("choosing a provider", () => {
  const providers = [
    { slug: "kcb", name: "KCB Bank Rwanda" },
    { slug: "equity-bank-rwanda", name: "Equity Bank Rwanda" },
    { slug: "mtn-rwanda", name: "MTN Rwanda" },
  ];

  it("shows each provider's logo, initials for one without, and picks by slug", async () => {
    const onPick = jest.fn();
    await render(<ProviderPicker providers={providers} onPick={onPick} />);
    expect(screen.getByTestId("logo-equity-bank-rwanda", hidden)).toBeTruthy();
    expect(screen.getByText("KB", hidden)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Equity Bank Rwanda" }));
    expect(onPick).toHaveBeenCalledWith("equity-bank-rwanda");
  });

  it("opens every provider under headings", async () => {
    await render(<ProviderPicker providers={providers} onPick={jest.fn()} />);
    expect(screen.queryByText("Banks")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "See all providers" }));
    expect(screen.getByText("Banks")).toBeTruthy();
    expect(screen.getByText("Mobile Money & telecoms")).toBeTruthy();
    expect(screen.getByRole("button", { name: "KCB Bank Rwanda" })).toBeTruthy();
  });

  it("goes back to all providers from the chosen one", async () => {
    const onClear = jest.fn();
    await render(<ChosenProvider provider={providers[2]} count={1} onClear={onClear} />);
    expect(screen.getByText("1 service")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "All providers" }));
    expect(onClear).toHaveBeenCalled();
  });
});

it("fills in the bank's name and marks the bank the name belongs to", async () => {
  const onPick = jest.fn();
  await render(<BankPicker name="My BK savings" onPick={onPick} />);
  expect(screen.getByRole("button", { name: "Bank of Kigali", selected: true })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "I&M Bank" }));
  expect(onPick).toHaveBeenCalledWith("I&M Bank");
});

it("shows no bank's logo for a wallet whose name doesn't say which bank it is", async () => {
  await render(<WalletLogo provider="bank" name="Savings" />);
  expect(screen.queryByTestId(/^logo-/, hidden)).toBeNull();
});
