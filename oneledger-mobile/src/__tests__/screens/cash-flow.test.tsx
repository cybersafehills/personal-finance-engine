import { render, screen } from "@testing-library/react-native";
import CashFlowScreen from "@/app/(app)/cash-flow";
import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";
import type { CurrencyOverview } from "@/features/insights/types";
import { homePeriods } from "@/features/home/live-data";
import { resetRouterMock } from "@/test/router-mock";

const mockWallets = jest.fn(), mockInsights = jest.fn(), mockRecent = jest.fn(), mockBalance = jest.fn(), mockBudget = jest.fn();
const mockStoreGet=jest.fn(),mockStoreSet=jest.fn();
jest.mock("@/lib/device-store",()=>({deviceStore:{get:(key:string)=>mockStoreGet(key),set:(key:string,value:string)=>mockStoreSet(key,value)}}));
const mockSpace = { activeId: "w1", active: { id: "w1", name: "Personal", kind: "personal" }, spaces: [] as {id:string;name:string;kind:string}[], setActive: jest.fn() };
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => mockSpace }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1", user_metadata: { full_name: "Fallback Name" } } } }) }));
jest.mock("@/api/mobile-api", () => ({ fetchWallets: () => mockWallets(), fetchBudgets: () => mockBudget(), fetchInsights: (p: unknown) => mockInsights(p) }));
jest.mock("@/features/home/live-data", () => ({ ...jest.requireActual("@/features/home/live-data"), profileName: async () => "Verified Person" }));
jest.mock("@/features/transactions/queries", () => ({ getCurrentBalance: () => mockBalance(), getTransactions: (p: unknown) => mockRecent(p) }));
jest.mock("@/features/notifications/queries", () => ({ getUnreadNotificationCount: async () => 2 }));
const wallet = { id: "a", name: "Real MoMo wallet", provider: "mtn_momo", currency: "RWF", isPrimary: true, latestTxnAt: null, balance: { status: "confirmed", amountMinor: 14416n, asOf: "2026-11-19T06:47:00Z", basis: "provider_reported", reasons: [] } };
const txn = (id: string) => ({ id, transaction_type: "merchant_payment", direction: "out", status: "success", settlement_state: "settled", currency: "RWF", amount_rwf: 1000, fee_rwf: 0, counterparty_name: "Live merchant " + id, occurred_at: "2026-11-19T06:47:00Z", category: "Food", category_decision_status: "confirmed" });
const block = (income: bigint, expense: bigint): CurrencyOverview => ({
  currency: "RWF", moneyInMinor: income, moneyOutMinor: expense, netMinor: income-expense,
  cashOutMinor: 0n, countIn: 2, countOut: 3, transfersExcluded: {amountMinor: 200n,count: 1}, pending: {amountMinor: 0n,count: 0},
  byCategory: [{ category: "Food", amountMinor: expense, count: 3, percentBps: 10000, drilldown: {} as never }], topPeople: [], compare: null, drilldowns: {} as never,
  trend: [{ bucketStart: new Date().toISOString().slice(0,7)+"-01", moneyInMinor: income, moneyOutMinor: expense, netMinor: income-expense }],
});
beforeEach(() => {
  resetRouterMock(); mockSpace.activeId="w1"; mockSpace.spaces=[];mockSpace.setActive.mockClear();
  mockStoreGet.mockReset().mockResolvedValue(null);mockStoreSet.mockReset().mockResolvedValue(undefined);
  [mockWallets,mockInsights,mockRecent,mockBalance].forEach(m=>m.mockReset());
  mockWallets.mockResolvedValue({ok:true,workspaceId:"w1",wallets:[wallet]});
  mockBalance.mockResolvedValue(null);
  mockBudget.mockResolvedValue({ok:true,budgets:[]});
  mockRecent.mockResolvedValue([txn("1"),txn("2"),txn("3"),txn("4")]);
  mockInsights.mockImplementation((p:{from:string,to:string}) => ({ok:true,workspaceId:"w1",overview:{from:p.from,to:p.to,latestTxnAt:null,skippedCurrencies:0,currencies:[block(p.from===homePeriods(new Date()).previousFrom?100000n:120000n,30000n)]}}));
});
const renderHome=()=>render(<PrivacyProvider><CashFlowScreen /></PrivacyProvider>);
it("shows today and this month side by side with their labels",async()=>{
 await renderHome();
 expect(await screen.findByText("Income")).toBeTruthy();
 expect(screen.getByText("Spent")).toBeTruthy();
 expect(screen.getByText("Received today")).toBeTruthy();
 expect(screen.getByText("Spent today")).toBeTruthy();
});
it("shows this month's income, spending and how much was kept, with no last-month percentages",async()=>{
 await renderHome();
 expect(await screen.findByText("You kept 75% of what you received this month")).toBeTruthy();
 expect(screen.queryByText(/vs last month/)).toBeNull();
 expect(screen.queryByText(/8.4%/)).toBeNull();
});
it("never shows a comparison that the outlook already answers, or invents one when the previous period is zero",async()=>{
 mockInsights.mockImplementation((p:{from:string,to:string})=>({ok:true,workspaceId:"w1",overview:{from:p.from,to:p.to,latestTxnAt:null,skippedCurrencies:0,currencies:[block(p.from===homePeriods(new Date()).previousFrom?0n:120000n,p.from===homePeriods(new Date()).previousFrom?0n:30000n)]}}));
 await renderHome();
 expect(await screen.findByText("You kept 75% of what you received this month")).toBeTruthy();
 expect(screen.queryByText(/No comparison yet|vs last month/)).toBeNull();
 expect(screen.queryByText(/Infinity|NaN/)).toBeNull();
});

it("keeps current trends visible when the prior-period API fails",async()=>{
 mockInsights.mockImplementation((p:{from:string,to:string})=>p.from===homePeriods(new Date()).previousFrom ? {ok:false,reason:"error",message:"Prior period unavailable"} : {ok:true,workspaceId:"w1",overview:{currencies:[block(120000n,30000n)]}});
 await renderHome();expect(await screen.findByText("You kept 75% of what you received this month")).toBeTruthy();
 expect(screen.queryByText("No comparison yet")).toBeNull();
});
it("does not report positive retention when spending exceeds income",async()=>{
 mockInsights.mockResolvedValue({ok:true,workspaceId:"w1",overview:{currencies:[block(100n,125n)]}});
 await renderHome();expect(await screen.findByText("You spent RWF 25 more than you received this month")).toBeTruthy();
 expect(screen.queryByText(/You kept/)).toBeNull();
});
