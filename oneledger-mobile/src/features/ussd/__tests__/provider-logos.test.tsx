import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { friendlyTemplate, spokenTemplate } from "../text";
import { monogramFor, ProviderLogo } from "../ProviderLogo";
import { getProviderLogos, providerLogoUrl, resetProviderLogoCache } from "../provider-logos";

const mockSelect = jest.fn();
jest.mock("@/api/supabase", () => ({ supabase: { from: () => ({ select: () => mockSelect() }) } }));

beforeEach(() => { resetProviderLogoCache(); mockSelect.mockReset(); });

describe("provider logo URLs", () => {
  it("only accepts a plain file name and builds a URL inside our own public bucket", () => {
    expect(providerLogoUrl("mtn-rwanda.png", "https://x.supabase.co/")).toBe("https://x.supabase.co/storage/v1/object/public/provider-logos/mtn-rwanda.png");
    for (const bad of ["https://evil.example/logo.png", "../x.png", "a/b.png", "logo.svg", "", null, 4]) expect(providerLogoUrl(bad, "https://x.supabase.co")).toBeUndefined();
    expect(providerLogoUrl("mtn.png", undefined)).toBeUndefined();
  });
  it("maps provider slugs to logos, dropping bad paths, and survives a failing read", async () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    mockSelect.mockResolvedValueOnce({ data: [{ slug: "mtn", logo_path: "mtn.png" }, { slug: "bad", logo_path: "http://evil/x.png" }, { slug: "none", logo_path: null }], error: null });
    expect(await getProviderLogos()).toEqual({ mtn: "https://x.supabase.co/storage/v1/object/public/provider-logos/mtn.png" });
    resetProviderLogoCache();
    mockSelect.mockResolvedValueOnce({ data: null, error: { message: "column logo_path does not exist" } });
    expect(await getProviderLogos()).toEqual({});
    resetProviderLogoCache();
    mockSelect.mockRejectedValueOnce(new Error("offline"));
    expect(await getProviderLogos()).toEqual({});
  });
});

describe("ProviderLogo", () => {
  it("always has a monogram, and a logo only when one exists", async () => {
    mockSelect.mockResolvedValue({ data: [], error: null });
    await render(<ProviderLogo slug="airtel" name="Airtel Rwanda" />);
    expect(screen.getByText("AI", { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId("provider-logo-image", { hidden: true })).toBeNull();
  });
  it("falls back to the monogram if the image fails", async () => {
    await render(<ProviderLogo slug="x" name="Bank of Kigali" logo="https://x.supabase.co/storage/v1/object/public/provider-logos/bk.png" />);
    await fireEvent(screen.getByTestId("provider-logo-image", { hidden: true }), "error");
    await waitFor(() => expect(screen.queryByTestId("provider-logo-image", { hidden: true })).toBeNull());
    expect(screen.getByText("KI", { hidden: true })).toBeTruthy();
  });
  it("derives stable initials", () => {
    expect(monogramFor("MTN Rwanda")).toBe("MTN");
    expect(monogramFor("Bank of Kigali")).toBe("KI");
    expect(monogramFor("Access Bank")).toBe("AC");
    expect(monogramFor("AB Bank")).toBe("AB");
    expect(monogramFor("I&M Bank Rwanda")).toBe("IM");
    expect(monogramFor("Airtel")).toBe("AI");
    expect(monogramFor("  ")).toBe("?");
  });
});

describe("template display", () => {
  it("hides raw placeholders from people", () => {
    expect(friendlyTemplate("*182*1*2*{receiver}*{amount}#")).toBe("*182*1*2*‹receiver›*‹amount›#");
    expect(friendlyTemplate("*182*{bill_number}#")).toBe("*182*‹bill number›#");
    expect(spokenTemplate("*182*1*2*{receiver}*{amount}#")).toBe("*182*1*2* receiver * amount #");
  });
});
