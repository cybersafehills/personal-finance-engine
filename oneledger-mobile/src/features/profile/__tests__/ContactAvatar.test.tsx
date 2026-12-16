import { render, screen } from "@testing-library/react-native";

import { TransactionItem } from "@/features/transactions/TransactionItem";
import type { TransactionRow } from "@/features/transactions/queries";

import { ContactAvatar, contactAvatarFor } from "../ContactAvatar";
import { stickerForKey } from "../stickers";

const images = () => screen.container.queryAll((node) => node.type === "Image");
const txn = {
  id: "t1", transaction_type: "money_sent", direction: "out", status: "success", currency: "RWF",
  amount_rwf: 1000, fee_rwf: 0, counterparty_name: "Aline Uwase", counterparty_reference: "0781234567",
  occurred_at: "2026-11-14T10:00:00Z", category: "Other",
} as TransactionRow;

describe("ContactAvatar", () => {
  it("shows the assigned people sticker, never a photo, and hides from screen readers", async () => {
    await render(<ContactAvatar name="Aline Uwase" />);
    const glyph = stickerForKey("aline uwase").glyph;
    expect(screen.getByText(glyph, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText(glyph)).toBeNull();
    expect(images()).toHaveLength(0);
  });
  it("is stable per name", () => {
    expect(contactAvatarFor("Aline Uwase")).toEqual(contactAvatarFor(" aline uwase "));
  });
  it("a counterparty who shared no photo never gets one: a plain row shows a sticker", async () => {
    await render(<TransactionItem transaction={txn} />);
    expect(images()).toHaveLength(0);
    expect(screen.getByText(stickerForKey("aline uwase").glyph, { includeHiddenElements: true })).toBeTruthy();
  });
  it("a purchase from a company shows its logo; a person with the same name never does", async () => {
    const row = (over: Partial<TransactionRow>) => <TransactionItem transaction={{ ...txn, ...over } as TransactionRow} />;
    for (const [type, name] of [["airtime", "Airtime"], ["merchant_payment", "MTN RWANDACELL LIMITED"], ["bill_payment", "IREMBO LTD"]]) {
      const view = await render(row({ transaction_type: type, counterparty_name: name }));
      expect(images()).toHaveLength(1);
      await view.unmount();
    }
    await render(row({ transaction_type: "money_sent", counterparty_name: "Chipper" }));
    expect(images()).toHaveLength(0);
  });
  it("Airtel airtime is never labelled or pictured as MTN", async () => {
    await render(<TransactionItem transaction={{ ...txn, transaction_type: "airtime", counterparty_name: "Airtel Airtime" } as TransactionRow} />);
    expect(screen.getByText("Airtel Airtime")).toBeTruthy();
    expect(images()).toHaveLength(1);
  });
  it("a shop without artwork keeps the shop icon", async () => {
    await render(<ContactAvatar kind="merchant" name="Simba Supermarket" />);
    expect(images()).toHaveLength(0);
  });
});
