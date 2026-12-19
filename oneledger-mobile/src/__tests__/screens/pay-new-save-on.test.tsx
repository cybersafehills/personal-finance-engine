import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { createPayIntent } from "@/api/mobile-api";
import PayNew from "@/app/(app)/pay-new";
import { setPayConfigCache } from "@/features/pay/config-cache";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

/** The accounts have loaded: the Send/Pay button stops being disabled. */
async function accountsReady() {
  await waitFor(() => expect(screen.getByRole("button", { name: /^(Send|Pay)$/ })).toBeEnabled());
}


const mockOffer = jest.fn();
const mockStart = jest.fn();
const mockAccounts = jest.fn();
const mockPrefs = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/mobile-api", () => ({
  createPayIntent: jest.fn(),
  fetchSaveOnOffer: (b: unknown) => mockOffer(b),
  startSaveOn: (b: unknown) => mockStart(b),
  fetchSaveOnPrefs: () => mockPrefs(),
}));
jest.mock("@/features/pay/recipients", () => ({
  ...jest.requireActual("@/features/pay/recipients"),
  getTrustedRecipients: () => Promise.resolve([]),
  getRecentRecipients: () => Promise.resolve([]),
}));
jest.mock("@/features/pay/quick-contacts", () => ({ loadQuickContacts: () => Promise.resolve([]) }));
jest.mock("@/features/pay/activity", () => ({ getPaymentTemplate: () => Promise.resolve(null) }));
jest.mock("@/features/pay/payment-accounts", () => ({ loadPayableAccounts: () => mockAccounts() }));

const savingOffer = {
  kind: "fee_saving",
  networkSlug: null,
  totalMinor: "180000",
  parts: [
    { index: 1, amountMinor: "150000", feeMinor: "250" },
    { index: 2, amountMinor: "30000", feeMinor: "250" },
  ],
  singleFeeMinor: "1500",
  plannedFeeMinor: "500",
  savingsMinor: "1000",
  feeBasis: "verified_tariff",
  capacityMinor: null,
  source: { label: "MTN Rwanda, MoMo Tariffs page", url: "https://www.mtn.co.rw/momo-tarrif/", asOf: "2026-11-24T10:00:00Z" },
};

beforeEach(() => {
  resetRouterMock();
  jest.mocked(createPayIntent).mockClear();
  mockOffer.mockReset();
  mockStart.mockReset();
  mockAccounts.mockReset();
  mockPrefs.mockReset().mockResolvedValue({ ok: true, preferences: { feeSavingEnabled: true, threshold: "balanced" }, levels: {} });
  mockAccounts.mockResolvedValue([{ id: "acc1", name: "MTN MoMo", provider: "mtn_momo" }]);
  mockOffer.mockResolvedValue({ ok: true, offer: null });
  setParams({ type: "pay_person" });
  setPayConfigCache({ paySplits: true });
});
afterEach(() => setPayConfigCache(null));

async function fill(recipient: string, amount: string) {
  // Over eKash the box takes accounts too, and says so.
  await fireEvent.changeText(await screen.findByLabelText("Receiver"), recipient);
  await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), amount);
}

describe("Pay a person with Save On", () => {
  it("offers no split over eKash, which the live server would code for the wrong network", async () => {
    await render(<PayNew />);
    await accountsReady();
    await fill("072 588 5223", "25000000");
    expect(screen.getByText(/eKash sends up to 10,000,000 RWF/)).toBeTruthy();
    await new Promise((r) => setTimeout(r, 600));
    expect(mockOffer).not.toHaveBeenCalled();
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("starts a split with the parts decided by the server", async () => {
    mockOffer.mockResolvedValue({ ok: true, offer: savingOffer });
    mockStart.mockResolvedValue({ ok: true, planId: "p1", intent: { id: "part1" }, index: null });
    await render(<PayNew />);
    await fill("078 123 4567", "180000");
    await fireEvent.press(await screen.findByRole("button", { name: /Lower fees available/ }, { timeout: 2000 }));
    await fireEvent.press(screen.getByRole("button", { name: "Split into 2 parts" }));
    await waitFor(() => expect(mockStart).toHaveBeenCalled());
    const body = mockStart.mock.calls[0][0];
    expect(body).toMatchObject({ paymentType: "pay_person", amountMinor: 180000, recipientMsisdn: "250781234567" });
    expect(body).not.toHaveProperty("parts");
    expect(body).not.toHaveProperty("networkSlug");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "part1" } }));
  });

  it("shows a fee saving for an MTN to MTN amount, and says it is one choice among two", async () => {
    mockOffer.mockResolvedValue({ ok: true, offer: savingOffer });
    await render(<PayNew />);
    await fill("078 123 4567", "180000");
    const banner = await screen.findByRole("button", { name: /Lower fees available/ }, { timeout: 2000 });
    expect(screen.queryByText("You save")).toBeNull();
    await fireEvent.press(banner);
    // The saving is said once, in the fee summary, with the effort it takes.
    expect(screen.getByText("You save")).toBeTruthy();
    expect(screen.getByText("1,000 RWF")).toBeTruthy();
    expect(screen.queryByText(/That saves|You keep/)).toBeNull();
    expect(screen.getByText("You'll send and approve 2 separate payments.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send as one transfer" })).toBeTruthy();
    expect(screen.getByText(/Send as one transfer below/)).toBeTruthy();
    // No eKash choice made: the offer is asked for without a network.
    expect(mockOffer).toHaveBeenLastCalledWith(expect.objectContaining({ amountMinor: 180000, recipientMsisdn: "250781234567" }));
  });

  it("says it checked when there is nothing to save, instead of staying silent", async () => {
    await render(<PayNew />);
    await fill("078 123 4567", "10000");
    expect(screen.getByText("Save On · Checking fees…")).toBeTruthy();
    expect(await screen.findByText("Save On · No saving suggested", {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.queryByText("Lower fees available")).toBeNull();
    expect(screen.queryByText("Above the eKash limit for one transfer")).toBeNull();
  });

  it("shows the server's reason when the split can't be started", async () => {
    mockOffer.mockResolvedValue({ ok: true, offer: savingOffer });
    mockStart.mockResolvedValue({ ok: false, reason: "error", code: "no_split", message: "No split is available for this payment." });
    await render(<PayNew />);
    await fill("078 123 4567", "180000");
    await fireEvent.press(await screen.findByRole("button", { name: /Lower fees available/ }, { timeout: 2000 }));
    await fireEvent.press(screen.getByRole("button", { name: "Split into 2 parts" }));
    expect(await screen.findByText("No split is available for this payment.")).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("says when Save On is switched off, with a way to turn it on", async () => {
    mockPrefs.mockResolvedValue({ ok: true, preferences: { feeSavingEnabled: false, threshold: "balanced" }, levels: {} });
    await render(<PayNew />);
    await fill("078 123 4567", "180000");
    await fireEvent.press(await screen.findByRole("button", { name: "Save On · Off. Turn on" }, { timeout: 2000 }));
    expect(router.push).toHaveBeenCalledWith("/save-on");
  });

  it("says when fees couldn't be checked", async () => {
    mockOffer.mockResolvedValue({ ok: false, reason: "error", code: null, message: "x" });
    await render(<PayNew />);
    await fill("078 123 4567", "180000");
    expect(await screen.findByText("Save On · Fees unavailable. Retry", {}, { timeout: 2000 })).toBeTruthy();
  });

  it("is invisible when Save On is off for this user", async () => {
    setPayConfigCache({ paySplits: false });
    await render(<PayNew />);
    await fill("078 123 4567", "25000000");
    expect(screen.queryByText(/Save On/)).toBeNull();
    expect(screen.queryByRole("button", { name: "How Save On works" })).toBeNull();
    await new Promise((r) => setTimeout(r, 600));
    expect(mockOffer).not.toHaveBeenCalled();
  });
});

describe("Pay with Save On, on the tap itself", () => {
  const wait = () => new Promise((r) => setTimeout(r, 600));

  it("shows an offer still on its way instead of preparing one transfer", async () => {
    mockOffer.mockResolvedValue({ ok: true, offer: savingOffer });
    await render(<PayNew />);
    await fill("078 123 4567", "180000");
    // Tapped before the delayed check has run.
    await fireEvent.press(screen.getByRole("button", { name: "Send 180,000 RWF" }));
    // The pop-up opens by itself on that tap, with both ways forward.
    expect(await screen.findByRole("button", { name: "Split into 2 parts" })).toBeTruthy();
    expect(jest.requireMock("@/api/mobile-api").createPayIntent).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Send as one transfer" })).toBeTruthy();
    await wait();
  });

  it("sends one transfer only after the person chooses it in the pop-up", async () => {
    const create = jest.requireMock("@/api/mobile-api").createPayIntent as jest.Mock;
    create.mockReset().mockResolvedValue({ ok: false, message: "Reached the server." });
    mockOffer.mockResolvedValue({ ok: true, offer: savingOffer });
    await render(<PayNew />);
    await fill("078 123 4567", "180000");
    await screen.findByRole("button", { name: /Lower fees available/ }, { timeout: 2000 });
    // The main button opens the choice instead of sending past it.
    await fireEvent.press(screen.getByRole("button", { name: "Send 180,000 RWF" }));
    expect(create).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Send as one transfer" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  });

  it("does not let a failed fee check block the payment", async () => {
    const create = jest.requireMock("@/api/mobile-api").createPayIntent as jest.Mock;
    create.mockResolvedValue({ ok: false, message: "Reached the server." });
    mockOffer.mockRejectedValue(new Error("offline"));
    await render(<PayNew />);
    await fill("078 123 4567", "5000");
    await fireEvent.press(screen.getByRole("button", { name: "Send 5,000 RWF" }));
    expect(await screen.findByText("Reached the server.")).toBeTruthy();
  });
});

describe("the amount box", () => {
  it("widens with every digit and with large text, without shrinking the type", () => {
    const { amountWidth } = jest.requireActual("@/app/(app)/pay-new");
    expect(amountWidth("55888000", 1)).toBeGreaterThanOrEqual(8 * 30);
    expect(amountWidth("1800", 1)).toBeGreaterThan(amountWidth("180", 1));
    expect(amountWidth("1800", 1.25)).toBeGreaterThan(amountWidth("1800", 1));
  });
});

it("retries a failed fee lookup on Send and shows the recovered offer before creating a payment", async () => {
  setPayConfigCache({ paySplits: true });
  mockOffer.mockResolvedValueOnce({ ok: false, reason: "error", code: null, message: "offline" }).mockResolvedValue({ ok: true, offer: savingOffer });
  await render(<PayNew />);
  await fill("078 123 4567", "180000");
  await screen.findByText("Save On · Fees unavailable. Retry", {}, { timeout: 2000 });
  await fireEvent.press(screen.getByRole("button", { name: "Send 180,000 RWF" }));
  expect(await screen.findByRole("button", { name: "Split into 2 parts" })).toBeTruthy();
  expect(mockOffer).toHaveBeenCalledTimes(2);
  expect(createPayIntent).not.toHaveBeenCalled();
});

it("lets a user retry a failed check without submitting the payment", async () => {
  setPayConfigCache({ paySplits: true });
  mockOffer.mockResolvedValueOnce({ ok: false, reason: "error", code: null, message: "offline" }).mockResolvedValue({ ok: true, offer: savingOffer });
  await render(<PayNew />);
  await fill("078 123 4567", "180000");
  await fireEvent.press(await screen.findByRole("button", { name: "Save On · Fees unavailable. Retry" }, { timeout: 2000 }));
  expect(await screen.findByRole("button", { name: /Lower fees available/ }, { timeout: 2000 })).toBeTruthy();
  expect(createPayIntent).not.toHaveBeenCalled();
});
