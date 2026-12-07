import { assertEquals } from "jsr:@std/assert@1";
import {
  formatMsisdn,
  isPaymentRequestsEnabled,
  type ResolveRow,
  toPublicView,
} from "./public-view.ts";

const open: ResolveRow = {
  status: "open",
  amount_minor: "5000",
  currency: "RWF",
  recipient_display: "Samuel N",
  reference: "Rent Nov",
  expires_at: "2026-11-22T12:00:00Z",
  destination_type: "momo_phone",
  destination_value: "250793000439",
};

Deno.test("open request shows amount, name, reference and a formatted number", () => {
  const v = toPublicView(open)!;
  assertEquals(v.status, "open");
  assertEquals(v.amountText.replace(/\s/g, " ").includes("5,000"), true);
  assertEquals(v.destination, {
    type: "momo_phone",
    display: "+250 793 000 439",
    value: "250793000439",
  });
  assertEquals(v.statusLabel.includes("not verified"), true);
});

Deno.test("non-open statuses never show a destination, even if the row carries one", () => {
  for (
    const status of ["expired", "cancelled", "marked_paid_by_owner", "matched"]
  ) {
    const v = toPublicView({ ...open, status })!;
    assertEquals(v.destination, null, status);
  }
});

Deno.test("merchant code destination", () => {
  const v = toPublicView({
    ...open,
    destination_type: "merchant_code",
    destination_value: "093011",
  })!;
  assertEquals(v.destination, {
    type: "merchant_code",
    display: "093011",
    value: "093011",
  });
});

Deno.test("anything malformed is refused rather than rendered", () => {
  assertEquals(toPublicView({ ...open, status: "paid" }), null);
  assertEquals(toPublicView({ ...open, currency: "GBP" }), null);
  assertEquals(toPublicView({ ...open, amount_minor: "abc" }), null);
  assertEquals(toPublicView({ ...open, amount_minor: "0" }), null);
  assertEquals(
    toPublicView({
      ...open,
      destination_value: "12",
      destination_type: "merchant_code",
    }),
    null,
  );
  assertEquals(
    toPublicView({ ...open, destination_value: "0693000439" }),
    null,
  );
  assertEquals(
    toPublicView({ ...open, destination_value: null }),
    toPublicView({ ...open, destination_value: null }),
  );
});

Deno.test("an open request with no destination is refused", () => {
  assertEquals(
    toPublicView({ ...open, destination_type: null, destination_value: null }),
    null,
  );
});

Deno.test("formatMsisdn + flag", () => {
  assertEquals(formatMsisdn("0793000439"), "+250 793 000 439");
  assertEquals(
    isPaymentRequestsEnabled({ PAYMENT_REQUESTS_ENABLED: "true" }),
    true,
  );
  assertEquals(
    isPaymentRequestsEnabled({ PAYMENT_REQUESTS_ENABLED: "TRUE" }),
    false,
  );
  assertEquals(isPaymentRequestsEnabled({}), false);
});

Deno.test("open amount is explicit, never shown as zero, and hides expired destinations", () => {
  const v = toPublicView({ ...open, amount_minor: null })!;
  assertEquals(v.amountMinor, null);
  assertEquals(v.amountText, "Payer chooses · RWF");
  assertEquals(v.destination?.value, "250793000439");
  assertEquals(toPublicView({ ...open, status: "expired", amount_minor: null })?.destination, null);
  assertEquals(toPublicView({ ...open, amount_minor: Number.MAX_SAFE_INTEGER + 1 }), null);
});

Deno.test("copying a fixed foreign-currency request preserves cents without locale separators", () => {
  assertEquals(toPublicView({ ...open, currency: "USD", amount_minor: "501" })?.amountCopyText, "5.01");
  assertEquals(toPublicView({ ...open, currency: "EUR", amount_minor: "100010" })?.amountCopyText, "1000.10");
  assertEquals(toPublicView(open)?.amountCopyText, "5000");
  assertEquals(toPublicView({ ...open, amount_minor: null })?.amountCopyText, null);
});

Deno.test("public descriptions remain distinct from references without widening identity data", () => {
  const view = toPublicView({ ...open, description: "Shared dinner", reference: "REF-42" })!;
  assertEquals(view.description, "Shared dinner");
  assertEquals(view.reference, "REF-42");
  assertEquals(toPublicView(open)?.description, null);
});
