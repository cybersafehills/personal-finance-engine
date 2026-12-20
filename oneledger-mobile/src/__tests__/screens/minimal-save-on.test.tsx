import { fireEvent, render, screen } from "@testing-library/react-native";

import { MinimalSaveOnSheet } from "@/features/save-on/MinimalSaveOnSheet";
import { SaveOnLine } from "@/features/save-on/SaveOnLine";
import type { SaveOnOffer } from "@/features/save-on/types";

const offer = {
  kind: "fee_saving",
  networkSlug: null,
  totalMinor: "200000",
  parts: [
    { index: 1, amountMinor: "150000", feeMinor: "250" },
    { index: 2, amountMinor: "50000", feeMinor: "250" },
  ],
  singleFeeMinor: "1500",
  plannedFeeMinor: "500",
  savingsMinor: "1000",
  feeBasis: "verified_tariff",
  capacityMinor: null,
  source: { label: "MTN Rwanda, MoMo Tariffs page", url: "https://www.mtn.co.rw/momo-tarrif/", asOf: "2026-11-24T10:00:00Z" },
} as unknown as SaveOnOffer;

const noop = () => {};

describe("Minimal Save On line", () => {
  it("names the saving and opens the choice", async () => {
    const open = jest.fn();
    await render(<SaveOnLine offer={offer} status={null} amount="200,000 RWF" disabled={false} onOpen={open} onSettings={noop} onRetry={noop} />);
    await fireEvent.press(screen.getByRole("button", { name: /Save 1,000 RWF in fees\. See how/ }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("sends the person to settings when Save On is off", async () => {
    const settings = jest.fn();
    await render(<SaveOnLine offer={null} status="off" amount="5,000 RWF" disabled={false} onOpen={noop} onSettings={settings} onRetry={noop} />);
    await fireEvent.press(screen.getByRole("button", { name: /Save On is off\. Turn on/ }));
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it("shows nothing when there is nothing to say", async () => {
    await render(<SaveOnLine offer={null} status={null} amount="" disabled={false} onOpen={noop} onSettings={noop} onRetry={noop} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Minimal Save On sheet", () => {
  it("leads with the saving, keeps the facts, and offers both ways forward", async () => {
    const accept = jest.fn();
    const one = jest.fn();
    await render(<MinimalSaveOnSheet offer={offer} visible busy={false} onAccept={accept} onSendOne={one} onClose={noop} onLearnMore={noop} />);
    expect(screen.getByRole("header", { name: "Save 1,000 RWF" })).toBeTruthy();
    expect(screen.getByText("You'll send and approve 2 separate payments.")).toBeTruthy();
    expect(screen.getByText(/Fee source: MTN Rwanda/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Split into 2 transfers" }));
    await fireEvent.press(screen.getByRole("button", { name: "Send as one transfer" }));
    expect(accept).toHaveBeenCalledTimes(1);
    expect(one).toHaveBeenCalledTimes(1);
  });
});
