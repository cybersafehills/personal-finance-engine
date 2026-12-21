import { assertEquals } from "jsr:@std/assert@1";
import {
  BANK_CHOICES,
  companyLogo,
  groupProviders,
  institutionInitials,
  providerLogo,
  serviceLogo,
  shortProviderName,
  walletLogo,
} from "../shared/institutions.ts";

// That every key has its artwork, and every seeded provider a key, is checked in
// oneledger-mobile/src/__tests__/provider-logos.test.tsx: CI runs these tests
// without file access.

Deno.test("an unknown provider has no logo, including names inherited by every object", () => {
  for (const slug of ["kcb", "", null, undefined, "constructor", "toString"]) assertEquals(providerLogo(slug), null);
});

Deno.test("Mobile Money services use the MoMo and Airtel Money logos, airtime the telecom's", () => {
  assertEquals(serviceLogo("mtn-rwanda", "mobile_money"), "mtn_momo");
  assertEquals(serviceLogo("mtn-rwanda", "airtime_data"), "mtn-rwanda");
  assertEquals(serviceLogo("airtel-rwanda", "mobile_money"), "airtel_money");
  assertEquals(serviceLogo("bank-of-kigali", "account_inquiry"), "bank-of-kigali");
});

Deno.test("a bank wallet gets a logo only when its name names one institution", () => {
  const bank = (name: string) => walletLogo("bank", name);
  assertEquals(bank("Equity Bank"), "equity-bank-rwanda");
  assertEquals(bank("My BK savings"), "bank-of-kigali");
  assertEquals(bank("I&M Bank (USD)"), "im-bank-rwanda");
  assertEquals(bank("i&m"), "im-bank-rwanda");
  assertEquals(bank("Bank of Africa"), "bank-of-africa-rwanda");
  // Not a bank's name, or not only one: no logo.
  for (const n of ["Savings", "Bank", "Home equity", "Access fund", "Bkash", "BK to Equity Bank", "KCB"]) assertEquals(bank(n), null, n);
});

Deno.test("Mobile Money follows the provider whatever the wallet is called; cash never has a logo", () => {
  assertEquals(walletLogo("mtn_momo", "Equity Bank"), "mtn_momo");
  assertEquals(walletLogo("airtel_money", "Savings"), "airtel_money");
  assertEquals(walletLogo("cash", "Equity Bank"), null);
  assertEquals(walletLogo(null, "Equity Bank"), null);
});

Deno.test("every bank offered when adding a wallet is recognised by the name it fills in", () => {
  for (const { key, name } of BANK_CHOICES) assertEquals(walletLogo("bank", name), key, name);
});

Deno.test("initials and short names", () => {
  assertEquals(institutionInitials("Urwego Bank Rwanda"), "UB");
  assertEquals(institutionInitials("KCB"), "K");
  assertEquals(institutionInitials("  "), "?");
  assertEquals(shortProviderName("Equity Bank Rwanda"), "Equity Bank");
});

Deno.test("providers are grouped in a fixed order and unknown ones are kept, under Other", () => {
  const groups = groupProviders(["rra", "kcb", "ecobank-rwanda", "bank-of-kigali", "mtn-rwanda"], (s) => s);
  assertEquals(groups.map((g) => [g.id, g.providers]), [
    ["mobile", ["mtn-rwanda"]],
    ["bank", ["bank-of-kigali", "ecobank-rwanda"]],
    ["government", ["rra"]],
    ["other", ["kcb"]],
  ]);
});

Deno.test("a company that was paid gets its logo from its whole name, however it is written", () => {
  assertEquals(companyLogo("MTN RWANDACELL LIMITED"), "mtn-rwanda");
  assertEquals(companyLogo("MTN Airtime"), "mtn-rwanda");
  assertEquals(companyLogo("Airtel Rwanda Ltd"), "airtel-rwanda");
  assertEquals(companyLogo("Airtel Money"), "airtel_money");
  assertEquals(companyLogo("I&M Bank (Rwanda) PLC"), "im-bank-rwanda");
  assertEquals(companyLogo("IREMBO LTD"), "irembo");
  assertEquals(companyLogo("Rwanda Revenue Authority"), "rra");
  // Only part of the name, or no logo for it.
  for (const n of ["BK TecHouse", "Access Pharmacy", "Irembo Coffee", "MTN Agent Claudine", "Unguka", "Airtime", "EUCL", "Ltd", "", null, undefined]) {
    assertEquals(companyLogo(n), null, String(n));
  }
});
