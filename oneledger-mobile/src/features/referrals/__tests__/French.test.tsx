import { render, screen } from "@testing-library/react-native";

import Referrals from "@/app/(app)/referrals";
import { WelcomePages } from "@/features/welcome/WelcomePages";
import { planLimitText } from "@/features/plan/limit-message";
import { subscriptionDisclosure } from "@/features/plan/disclosure";
import { clearQueryCache } from "@/hooks/query-cache";
import { resetLocaleForTests, setLocale } from "@/i18n/store";

jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), useLocalSearchParams: () => ({}) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: null, signOut: () => {} }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: null, spaces: [], setActive: () => {} }) }));
const mockLoad = jest.fn();
jest.mock("@/features/referrals/actions", () => ({ loadReferrals: () => mockLoad(), applyReferral: jest.fn() }));
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: async () => ({ referrals: true }) }));
jest.mock("@/features/more/flags-cache", () => ({ useMoreFlags: () => null }));

const offer = { headline: null, message: null, plan: "household", referrerDays: 30, friendDays: 14, milestones: [{ friends: 3, days: 30 }], qualifyTransactions: 5, qualifyActiveDays: 3, qualifyWithinDays: 30, claimWindowDays: 14, maxRewards: 10, reviewed: false, endsAt: null };
const live = { available: true, campaign: "Launch", code: "K7MP2QXR", url: "https://oneledger.me/join/K7MP2QXR", offer, canApply: false, joined: 2, waiting: 1, counted: 1, rewards: [], invitation: null };

beforeEach(() => { clearQueryCache(); setLocale("fr", { persist: false }); });
afterEach(() => resetLocaleForTests());

describe("growth screens in French", () => {
  it("shows Invite friends, with the offer's words written in French", async () => {
    mockLoad.mockResolvedValue(live);
    await render(<Referrals />);
    expect(await screen.findByText("Recevez 30\u00a0jours gratuits, et votre ami 14\u00a0jours gratuits")).toBeTruthy();
    expect(screen.getByText("Inviter des amis")).toBeTruthy();
    expect(screen.getByLabelText("Inscrits\u00a0: 2")).toBeTruthy();
    expect(screen.getByText("Comment ça marche")).toBeTruthy();
  });

  it("shows the welcome pages", async () => {
    await render(<WelcomePages onSignIn={() => {}} onCreateAccount={() => {}} />);
    expect(screen.getByText("Tout votre argent, un registre clair")).toBeTruthy();
    expect(screen.getByText("Suivant")).toBeTruthy();
    expect(screen.getByLabelText("Page 1 sur 3")).toBeTruthy();
  });

  it("writes the plan limit and the purchase disclosure in French", () => {
    expect(planLimitText({ code: "plan_limit_reached", kind: "wallets", limit: 1, plan: "free" }))
      .toBe("Votre formule permet jusqu'à 1 portefeuille. Tout ce que vous avez déjà reste disponible. Comparez les formules dans Formule et facturation.");
    expect(subscriptionDisclosure({ plan: "vip", interval: "monthly" }, { price: "2,49\u00a0$", trialDays: null }).details[0])
      .toBe("OneLedger Personal Plus, abonnement mensuel pour cet Espace.");
  });
});
