import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";
import Referrals from "@/app/(app)/referrals";
import { resetRouterMock, router } from "@/test/router-mock";
import { clearQueryCache } from "@/hooks/query-cache";

const mockLoad = jest.fn(), mockApply = jest.fn();
let mockParams: { code?: string } = {};
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), useLocalSearchParams: () => mockParams }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: null, signOut: () => {} }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: null, spaces: [], setActive: () => {} }) }));
jest.mock("@/features/referrals/actions", () => ({ loadReferrals: () => mockLoad(), applyReferral: (code: string) => mockApply(code) }));

const mockFlags = jest.fn(), mockRemembered = jest.fn();
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: () => mockFlags() }));
jest.mock("@/features/more/flags-cache", () => ({ useMoreFlags: () => mockRemembered() }));

const offer = { headline: null, message: null, plan: "household", referrerDays: 30, friendDays: 14, milestones: [{ friends: 3, days: 30 }], qualifyTransactions: 5, qualifyActiveDays: 3, qualifyWithinDays: 30, claimWindowDays: 14, maxRewards: 10, reviewed: false, endsAt: null, creditsPerFriend: 0, creditValidMonths: 6, credits: 0, creditDays: null };
const live = { available: true, campaign: "Launch", code: "K7MP2QXR", url: "https://oneledger.me/join/K7MP2QXR", offer, canApply: false, joined: 2, waiting: 1, counted: 1, rewards: [], credits: { remaining: 0, earned: 0, nextExpiry: null }, invitation: null };
const reward = { id: "r1", kind: "referrer", friends: null, plan: "household", days: 30, status: "running", startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-31T00:00:00Z", earnedAt: "2026-12-01T00:00:00Z" };
const show = async (summary: object) => { mockLoad.mockResolvedValue({ ...live, ...summary }); await render(<Referrals />); };

beforeEach(() => { resetRouterMock(); clearQueryCache(); mockLoad.mockReset(); mockApply.mockReset(); mockParams = {}; mockFlags.mockReset().mockResolvedValue({ referrals: true }); mockRemembered.mockReset().mockReturnValue(null); });

it("leads with the offer, the code and a ready-made message", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
  await show({});
  expect(await screen.findByText("Get 30 free days while your friend gets 14 free days")).toBeTruthy();
  // The giveaway banner leads; the code card below it does not repeat the offer.
  expect(screen.getByTestId("giveaway-banner")).toBeTruthy();
  expect(screen.getAllByText("Get 30 free days while your friend gets 14 free days")).toHaveLength(1);
  expect(screen.getByText("Your invitation")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  expect(screen.getByText("K7MP 2QXR")).toBeTruthy();
  expect(screen.getByLabelText("Joined: 2")).toBeTruthy();
  expect(screen.getByLabelText("Bonus: 30 days more at 3 friends, 1 of 3")).toBeTruthy();
  expect(screen.queryByText("Did someone invite you?")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Share invitation" }));
  // iOS gets the link on its own, so the share sheet shows it as a card; Android gets it in the text.
  const sent = share.mock.calls[0][0] as { message: string; url?: string };
  expect(sent.url ?? sent.message).toContain("https://oneledger.me/join/K7MP2QXR");
  expect(sent.message).toContain("K7MP2QXR");
  await fireEvent.press(screen.getByRole("button", { name: "Show a QR code" }));
  expect(screen.getByLabelText("QR code for your OneLedger invitation")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "The rules" }));
  expect(screen.getByText(/They count once they record 5 transactions on 3 different days/)).toBeTruthy();
});

it("with no offer running it is still useful, and earned days stay in sight", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
  await show({ available: false, offer: null, code: null, url: null, rewards: [reward] });
  expect(screen.queryByTestId("giveaway-banner")).toBeNull();
  await fireEvent.press(await screen.findByRole("button", { name: "Share OneLedger" }));
  expect(share).toHaveBeenLastCalledWith({ message: expect.stringContaining("https://www.oneledger.me") });
  expect(screen.getByText("Free days earned: 30")).toBeTruthy();
  expect(screen.getByText("Running until 31 December 2026")).toBeTruthy();
  for (const gone of ["How it works", "Your friends", "The rules"]) expect(screen.queryByText(gone)).toBeNull();
});

it("a new person adds a friend's code, and sees why a wrong one fails", async () => {
  await show({ canApply: true });
  const box = await screen.findByLabelText("Who invited you");
  mockApply.mockResolvedValueOnce("refused");
  await fireEvent.changeText(box, "zzzz zzzz");
  await fireEvent.press(screen.getByRole("button", { name: "Use code" }));
  expect(await screen.findByText(/That code can’t be used/)).toBeTruthy();
  mockApply.mockResolvedValueOnce("recorded");
  mockLoad.mockResolvedValue({ ...live, invitation: { status: "attributed", rewards: true, plan: "household", days: 14, transactions: 2, transactionsNeeded: 5, activeDays: 1, activeDaysNeeded: 3, until: "2027-01-15T00:00:00Z" } });
  await fireEvent.changeText(box, "k7mp 2qxr");
  await fireEvent.press(screen.getByRole("button", { name: "Use code" }));
  expect(await screen.findByText("14 days of Personal Plus waiting for you")).toBeTruthy();
  expect(screen.getByLabelText("Transactions recorded, 2 of 5")).toBeTruthy();
  expect(screen.getByText("You have until 15 January 2027.")).toBeTruthy();
  expect(screen.queryByText("Did someone invite you?")).toBeNull();
});

it("an invitation link fills in the code but never applies it", async () => {
  mockParams = { code: "K7MP2QXR" };
  await show({ canApply: true });
  expect((await screen.findByLabelText("Who invited you")).props.value).toBe("K7MP 2QXR");
  expect(mockApply).not.toHaveBeenCalled();
});

it("a page opened from a link has its own way out", async () => {
  router.canGoBack.mockReturnValue(false);
  await show({});
  await fireEvent.press(await screen.findByRole("button", { name: "Done" }));
  expect(router.replace).toHaveBeenCalledWith("/");
});

it("explains a link opened by someone who is not new", async () => {
  mockParams = { code: "K7MP2QXR" };
  await show({});
  expect(await screen.findByText(/Codes are for people who are new/)).toBeTruthy();
});

it("offers to try again when nothing can be loaded", async () => {
  mockLoad.mockRejectedValue(new Error("offline"));
  await render(<Referrals />);
  expect(await screen.findByText("Invitations couldn’t load")).toBeTruthy();
  mockLoad.mockResolvedValue(live);
  await act(async () => { await fireEvent.press(screen.getByRole("button", { name: "Try again" })); });
  await waitFor(() => expect(screen.getByText("K7MP 2QXR")).toBeTruthy());
});

it.each([["off", { referrals: false }], ["unknown", null]])("a link goes Home and shows nothing while invitations are %s", async (_, flags) => {
  mockFlags.mockResolvedValue(flags);
  mockParams = { code: "K7MP2QXR" };
  await show({});
  expect(await screen.findByText("Redirect to /")).toBeTruthy();
  expect(screen.queryByText("Invite friends")).toBeNull();
  expect(mockLoad).not.toHaveBeenCalled();
});

it("opens at once when the phone remembers invitations are on", async () => {
  mockFlags.mockReturnValue(new Promise(() => {}));
  mockRemembered.mockReturnValue({ referrals: true });
  await show({});
  expect(await screen.findByText("K7MP 2QXR")).toBeTruthy();
});

it("stays open offline when the phone remembers invitations are on", async () => {
  mockFlags.mockResolvedValue(null);
  mockRemembered.mockReturnValue({ referrals: true });
  await show({});
  expect(await screen.findByText("K7MP 2QXR")).toBeTruthy();
  expect(screen.queryByText("Redirect to /")).toBeNull();
});

it("a remembered off does not shut out someone once invitations are on", async () => {
  mockRemembered.mockReturnValue({ referrals: false });
  await show({});
  expect(await screen.findByText("K7MP 2QXR")).toBeTruthy();
});

it("says what friends past the free-days limit earn, and shows the credits", async () => {
  await show({ offer: { ...offer, maxRewards: 1, creditsPerFriend: 5 }, credits: { remaining: 4, earned: 5, nextExpiry: "2027-06-20T10:00:00Z" } });
  expect(await screen.findByText(/Every friend after your first earns you 5 credits\. Use them for statements, reports and more/)).toBeTruthy();
  expect(screen.getByText("4 credits to use")).toBeTruthy();
  expect(screen.getByText(/The next expire on 20 June 2027/)).toBeTruthy();
  expect(screen.getByText("+5 credits")).toBeTruthy();
});

it("still opens with a summary saved before credits existed", async () => {
  await show({ credits: undefined });
  expect(await screen.findByLabelText("Joined: 2")).toBeTruthy();
  expect(screen.queryByText(/credits to use/)).toBeNull();
});
