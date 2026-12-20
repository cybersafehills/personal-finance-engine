import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Platform } from "react-native";
import Home from "@/app/(app)/(tabs)/index";
import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";
import type { CurrencyOverview } from "@/features/insights/types";
import { homePeriods } from "@/features/home/live-data";
import { router, resetRouterMock } from "@/test/router-mock";
import { NavigationChromeContext } from "@/components/shell/NavigationChromeContext";

const mockWallets = jest.fn(), mockInsights = jest.fn(), mockRecent = jest.fn(), mockBalance = jest.fn(), mockBudget = jest.fn();
const mockStoreGet=jest.fn(),mockStoreSet=jest.fn();
const mockQuick=jest.fn(),mockReport=jest.fn(),mockAck=jest.fn();
jest.mock("@/features/pay/quick-contacts",()=>({loadQuickContacts:()=>mockQuick()}));
jest.mock("@/features/home/monthly-report",()=>({loadMonthlyReport:(u:string,s:string)=>mockReport(u,s),acknowledgeMonthlyReport:async(u:string,s:string,id:string)=>mockAck(u,s,id)}));
jest.mock("@/lib/device-store",()=>({deviceStore:{get:(key:string)=>mockStoreGet(key),set:(key:string,value:string)=>mockStoreSet(key,value)}}));
const mockSpace = { activeId: "w1", active: { id: "w1", name: "Personal", kind: "personal" }, spaces: [] as {id:string;name:string;kind:string}[], setActive: jest.fn() };
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockCapture=jest.fn(),mockEngine={supported:false};
jest.mock("@/features/capture/capture",()=>({get captureSupported(){return mockEngine.supported;},getCaptureHealth:()=>mockCapture()}));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => mockSpace }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1", user_metadata: { full_name: "Fallback Name" } } } }) }));
jest.mock("@/api/mobile-api", () => ({ fetchWallets: () => mockWallets(), fetchBudgets: () => mockBudget(), fetchInsights: (p: unknown) => mockInsights(p) }));
jest.mock("@/features/transactions/queries", () => ({ getCurrentBalance: () => mockBalance(), getTransactions: (p: unknown) => mockRecent(p) }));
const wallet = { id: "a", name: "Real MoMo wallet", provider: "mtn_momo", currency: "RWF", isPrimary: true, latestTxnAt: null, balance: { status: "confirmed", amountMinor: 14416n, asOf: "2026-11-19T06:47:00Z", basis: "provider_reported", reasons: [] } };
const txn = (id: string) => ({ id, transaction_type: "merchant_payment", direction: "out", status: "success", settlement_state: "settled", currency: "RWF", amount_rwf: 1000, fee_rwf: 0, counterparty_name: "Live merchant " + id, occurred_at: "2026-11-19T06:47:00Z", category: "Food", category_decision_status: "confirmed" });
const block = (income: bigint, expense: bigint): CurrencyOverview => ({
  currency: "RWF", moneyInMinor: income, moneyOutMinor: expense, netMinor: income-expense,
  cashOutMinor: 0n, countIn: 2, countOut: 3, transfersExcluded: {amountMinor: 200n,count: 1}, pending: {amountMinor: 0n,count: 0},
  byCategory: [{ category: "Food", amountMinor: expense, count: 3, percentBps: 10000, drilldown: {} as never }], topPeople: [], compare: null, drilldowns: {} as never,
  trend: [{ bucketStart: new Date().toISOString().slice(0,7)+"-01", moneyInMinor: income, moneyOutMinor: expense, netMinor: income-expense }],
});
beforeEach(() => {
  mockEngine.supported=false;mockCapture.mockReset().mockResolvedValue(null);
  resetRouterMock(); mockSpace.activeId="w1"; mockSpace.spaces=[];mockSpace.setActive.mockClear();
  mockStoreGet.mockReset().mockResolvedValue(null);mockStoreSet.mockReset().mockResolvedValue(undefined);
  [mockWallets,mockInsights,mockRecent,mockBalance].forEach(m=>m.mockReset());
  mockQuick.mockReset().mockResolvedValue([]);mockReport.mockReset().mockResolvedValue(null);mockAck.mockReset();
  mockWallets.mockResolvedValue({ok:true,workspaceId:"w1",wallets:[wallet]});
  mockBalance.mockResolvedValue(null);
  mockBudget.mockResolvedValue({ok:true,budgets:[]});
  mockRecent.mockResolvedValue([txn("1"),txn("2"),txn("3"),txn("4")]);
  mockInsights.mockImplementation((p:{from:string,to:string}) => ({ok:true,workspaceId:"w1",overview:{from:p.from,to:p.to,latestTxnAt:null,skippedCurrencies:0,currencies:[block(p.from===homePeriods(new Date()).previousFrom?100000n:120000n,30000n)]}}));
});
const renderHome=()=>render(<PrivacyProvider><Home /></PrivacyProvider>);
describe("live Home", () => {
  it("holds the recent-transactions space with row skeletons, not loading text, until they arrive",async()=>{
    mockRecent.mockReturnValue(new Promise(()=>{}));
    await renderHome();
    expect(screen.getByTestId("home-recent-skeleton")).toBeTruthy();
    expect(screen.queryByText("Loading transactions…")).toBeNull();
  });
  it("draws the last recent transactions on the first frame of a repeat visit",async()=>{
    const first=await renderHome(); await screen.findByText("Live merchant 1");
    await first.unmount();
    mockRecent.mockReturnValue(new Promise(()=>{}));
    await renderHome();
    expect(screen.getByText("Live merchant 1")).toBeTruthy();
    expect(screen.queryByTestId("home-recent-skeleton")).toBeNull();
  });
  it("uses real wallet, profile and analytics values instead of sample figures",async()=>{
    await renderHome();
    expect((await screen.findAllByText("Real MoMo wallet")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("RWF 14,416").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/2,485,750/)).toBeNull();
    expect(screen.getAllByText("RWF 120K").length).toBeGreaterThan(0);
  });
  it("shows only three recent entries and scopes the read to the active Space",async()=>{
    await renderHome(); await screen.findByText("Live merchant 1");
    expect(mockRecent).toHaveBeenCalledWith({limit:3,workspaceId:"w1"});
    expect(screen.getByText("Live merchant 3")).toBeTruthy();
    expect(screen.queryByText("Live merchant 4")).toBeNull();
  });
  it("opens the add form, wallets and the unfiltered Transactions tab",async()=>{
    await renderHome(); await screen.findAllByText("Real MoMo wallet");
    await fireEvent.press(screen.getByRole("button",{name:"Add transaction to Real MoMo wallet"}));
    expect(router.push).toHaveBeenLastCalledWith({pathname:"/add-transaction",params:{accountId:"a"}});
    await fireEvent.press(screen.getByRole("button",{name:"View Real MoMo wallet"}));
    expect(router.push).toHaveBeenLastCalledWith({pathname:"/wallet/[id]",params:{id:"a"}});
    await fireEvent.press(screen.getByRole("button",{name:"View all"}));
    expect(router.navigate).toHaveBeenCalledWith(expect.objectContaining({pathname:"/transactions",params:expect.objectContaining({category:"",period:"all"})}));
  });
  it("masks balances, recent entries, summaries and chart values",async()=>{
    await renderHome(); await screen.findAllByText("RWF 120K");
    await fireEvent.press(screen.getByRole("button",{name:"Hide balances"}));
    expect(screen.queryByText("RWF 14,416")).toBeNull();
    expect(screen.queryByText("RWF 120K")).toBeNull();
    expect(screen.queryByText("−RWF 1,000")).toBeNull();
    expect(screen.getByRole("button",{name:"Show balances"})).toBeTruthy();
    expect(screen.queryByText(/of what you received/)).toBeNull();
  });
  it("keeps recent transactions working when the fallback snapshot fails",async()=>{
    mockBalance.mockRejectedValue(new Error("balance unavailable"));
    await renderHome();
    expect(await screen.findByText("Live merchant 1")).toBeTruthy();
  });
  it("does not label incomplete balances as total available balance",async()=>{
    mockWallets.mockResolvedValue({ok:true,workspaceId:"w1",wallets:[wallet,{...wallet,id:"b",name:"Unknown bank",balance:{...wallet.balance,status:"unavailable",amountMinor:null,asOf:null}}]});
    await renderHome(); await screen.findAllByText("Unknown bank");
    expect(screen.queryByText(/Total available balance/)).toBeNull();
    expect(screen.queryByText(/Partial balance/)).toBeNull();
    await fireEvent.press(screen.getByRole("button",{name:"Next wallet"}));
    expect(screen.getAllByText("Not available")[0]).toBeTruthy();
  });
  it("does not substitute zeroes or sample charts when analytics are unavailable",async()=>{
    mockInsights.mockResolvedValue({ok:false,reason:"unavailable",message:"Insights is unavailable for this Space."});
    await renderHome();
    expect((await screen.findAllByText("Insights is unavailable for this Space.")).length).toBeGreaterThan(0);
    expect(screen.queryByText("RWF 120K")).toBeNull();
    expect(screen.queryByText(/8.4%/)).toBeNull();
  });
  it("hides the previous Space's data while the new Space is loading",async()=>{
    const view=await renderHome(); await screen.findByText("Live merchant 1");
    let resolveRecent:(v:unknown)=>void=()=>{}, resolveWallets:(v:unknown)=>void=()=>{};
    mockRecent.mockImplementation(()=>new Promise(resolve=>{resolveRecent=resolve;}));
    mockWallets.mockImplementation(()=>new Promise(resolve=>{resolveWallets=resolve;}));
    mockSpace.activeId="w2";
    await view.rerender(<PrivacyProvider><Home /></PrivacyProvider>);
    expect(screen.queryByText("Live merchant 1")).toBeNull();
    expect(screen.queryByText("Real MoMo wallet")).toBeNull();
    resolveRecent([]);resolveWallets({ok:true,workspaceId:"w2",wallets:[]});
    await waitFor(()=>expect(mockRecent).toHaveBeenLastCalledWith({limit:3,workspaceId:"w2"}));
    expect(mockStoreGet).toHaveBeenCalledWith("ol.home.wallet.v1.u1.w2");
  });
});


describe("compact Home navigation and sections", () => {
  it("starts analysis cards pinned and expanded and saves an unpin choice", async () => {
    await renderHome();await screen.findAllByText("Real MoMo wallet");
    expect(screen.getByRole("button",{name:"Cash flow trends"}).props.accessibilityState.expanded).toBe(true);
    expect(screen.getByRole("button",{name:"Spending breakdown"}).props.accessibilityState.expanded).toBe(true);
    expect(screen.getByText("Total spent")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button",{name:"Unpin Cash flow trends"}));
    expect(screen.getByRole("button",{name:"Cash flow trends"}).props.accessibilityState.expanded).toBe(false);
    expect(mockStoreSet).toHaveBeenCalledWith("ol.home.pin.v1.u1.w1.trends","false");
    expect(screen.getByRole("button",{name:"Spending breakdown"}).props.accessibilityState.expanded).toBe(true);
    await fireEvent.press(screen.getByRole("button",{name:"Pin Cash flow trends"}));
    expect(screen.getByRole("button",{name:"Cash flow trends"}).props.accessibilityState.expanded).toBe(true);
  });
  it("sizes the gradient to the entire native balance card", async () => {
    await renderHome(); await screen.findAllByText("Real MoMo wallet");
    await fireEvent(screen.getByTestId("balance-card"),"layout",{nativeEvent:{layout:{width:358,height:190}}});
    expect(screen.getByTestId("balance-card-background").props.width).toBe(358);
    expect(screen.getByTestId("balance-card-background").props.height).toBe(190);
  });
  it("opens the selected wallet detail and shows today's activity", async () => {
    await renderHome(); await screen.findAllByText("Real MoMo wallet");
    expect(screen.getByText("Received today")).toBeTruthy();
    expect(screen.getByText("Spent today")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button",{name:"View Real MoMo wallet"}));
    expect(router.push).toHaveBeenLastCalledWith({pathname:"/wallet/[id]",params:{id:"a"}});
  });
  it("shows the active currency's current budget as a ring that opens Plan",async()=>{
    const day=new Date().toISOString().slice(0,7);
    const b={id:"budget",name:"Live budget",currency:"RWF",periodStart:day+"-01",periodEnd:day+"-31",allocations:[{type:"needs",label:"Needs",targetMinor:100000,actualMinor:25000,remainingMinor:75000,percentConsumed:25,projectedMinor:50000,status:"healthy"}],uncategorizedCount:0,unmappedCount:0};
    mockBudget.mockResolvedValue({ok:true,budgets:[{...b,id:"usd",currency:"USD",name:"Other currency"},b]});
    await renderHome(); await screen.findByText("25%");
    const ring=screen.getByRole("button",{name:/Live budget. 25% used. On track.*Remaining RWF 75K. Projected at period end RWF 50K. View plan/});
    expect(screen.getByTestId("budget-ring-arc")).toBeTruthy();
    expect(screen.queryByText(/Other currency/)).toBeNull();
    await fireEvent.press(ring);
    expect(router.navigate).toHaveBeenLastCalledWith("/plan");
    await fireEvent.press(screen.getByRole("button",{name:"Hide balances"}));
    expect(screen.queryByText("25%")).toBeNull();
    expect(screen.queryByTestId("budget-ring-arc")).toBeNull();
    expect(screen.getByRole("button",{name:/Live budget.*Amounts hidden. View plan/})).toBeTruthy();
  });
  it("shows an empty ring, and no invented percentage, without a budget",async()=>{
    await renderHome(); await screen.findAllByText("Real MoMo wallet");
    expect(await screen.findByRole("button",{name:"No active RWF budget. View plan"})).toBeTruthy();
    expect(screen.queryByTestId("budget-ring-arc")).toBeNull();
  });
});


describe("individual wallet landing cards", () => {
 const bank={...wallet,id:"bank",name:"Equity Bank",provider:"bank",isPrimary:false,balance:{...wallet.balance,amountMinor:32900n}};
 it("swipes between separate wallet amounts and never combines them",async()=>{
  mockWallets.mockResolvedValue({ok:true,workspaceId:"w1",wallets:[wallet,bank]});
  await renderHome();await screen.findByRole("button",{name:"Next wallet"});
  expect(screen.getByRole("button",{name:"Next wallet"}).props.accessibilityValue.text).toBe("1 of 2: Real MoMo wallet");
  expect(screen.queryByText("RWF 47,316")).toBeNull();
  expect(screen.queryByText(/2 wallets/)).toBeNull();
  const pager=screen.getByTestId("wallet-carousel");
  await fireEvent(pager,"momentumScrollEnd",{nativeEvent:{contentOffset:{x:pager.props.contentOffset.x+358,y:0}}});
  expect(screen.getByRole("button",{name:"Next wallet"}).props.accessibilityValue.text).toBe("2 of 2: Equity Bank");
  expect(screen.getByRole("button",{name:"View Equity Bank"})).toBeTruthy();
 });
 it("saves a chosen landing wallet and restores it at the front on next launch",async()=>{
  mockWallets.mockResolvedValue({ok:true,workspaceId:"w1",wallets:[wallet,bank]});
  const view=await renderHome();await screen.findByRole("button",{name:"Next wallet"});
  await fireEvent.press(screen.getByRole("button",{name:"Next wallet"}));
  await fireEvent.press(screen.getByRole("button",{name:"Use Equity Bank on launch"}));
  await waitFor(()=>expect(mockStoreSet).toHaveBeenCalledWith("ol.home.wallet.v1.u1.w1","bank"));
  await screen.findByRole("button",{name:"Equity Bank is the default landing wallet"});
  await view.unmount();mockStoreGet.mockResolvedValue("bank");
  await renderHome();await screen.findByRole("button",{name:"Equity Bank is the default landing wallet"});
  expect(screen.getByTestId("wallet-carousel").props.contentOffset.x).toBe(0);
  expect(screen.getByRole("button",{name:"View Equity Bank"})).toBeTruthy();
 });
 it("keeps the previous default when saving the new preference fails",async()=>{
  mockStoreSet.mockRejectedValue(new Error("storage unavailable"));
  mockWallets.mockResolvedValue({ok:true,workspaceId:"w1",wallets:[wallet,bank]});
  await renderHome();await screen.findByRole("button",{name:"Next wallet"});
  await fireEvent.press(screen.getByRole("button",{name:"Next wallet"}));
  await fireEvent.press(screen.getByRole("button",{name:"Use Equity Bank on launch"}));
  expect(await screen.findByText("Couldn’t save your default wallet. Try again.")).toBeTruthy();
  expect(screen.getByRole("button",{name:"Use Equity Bank on launch"})).toBeTruthy();
 });
});


it("falls back to an available wallet when the saved landing wallet was removed",async()=>{
 mockStoreGet.mockResolvedValue("removed-wallet");
 await renderHome();await screen.findByRole("button",{name:"Real MoMo wallet is the default landing wallet"});
 expect(screen.getByRole("button",{name:"View Real MoMo wallet"})).toBeTruthy();
 expect(screen.queryByText("removed-wallet")).toBeNull();
});


it("opens the Space picker from the account type inside the balance card",async()=>{
 mockSpace.spaces=[{id:"w1",name:"Personal",kind:"personal"},{id:"w2",name:"Household",kind:"household"}];
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 const picker=within(screen.getByTestId("balance-card")).getByRole("button",{name:"Change Space, Personal"});
 expect(picker.props.accessibilityValue).toEqual({text:"Personal"});
 await fireEvent.press(picker);
 await fireEvent.press(await screen.findByText("Household"));expect(mockSpace.setActive).toHaveBeenCalledWith("w2");
});
it("opens on the balance, without a banner or greeting",async()=>{
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 expect(screen.queryByText("OneLedger")).toBeNull();expect(screen.queryByText("Money overview")).toBeNull();
 expect(screen.queryByText(/Good morning|Good afternoon|Good evening/)).toBeNull();
});

it("keeps cash flow off Home and links to it from the trend graph",async()=>{
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 expect(screen.queryByText(/of what you received/)).toBeNull();
 await fireEvent.press(screen.getByRole("button",{name:"See cash flow details"}));
 expect(router.push).toHaveBeenLastCalledWith({pathname:"/cash-flow",params:{currency:"RWF"}});
});
it("puts today's figures directly after the balance card, ahead of recent transactions",async()=>{
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 // Every piece of text and button label, in the order it appears on screen.
 const words:string[]=[];
 const walk=(n:unknown):void=>{if(typeof n==="string"){words.push(n);return;}if(Array.isArray(n)){n.forEach(walk);return;}const node=n as {props?:Record<string,unknown>;children?:unknown}|null;if(!node)return;if(typeof node.props?.accessibilityLabel==="string")words.push(node.props.accessibilityLabel);walk(node.children??[]);};
 walk(screen.toJSON());
 const tree=words.join("|");
 expect(tree.indexOf("Last updated on")).toBeLessThan(tree.indexOf("Received today"));
 expect(tree.indexOf("Received today")).toBeLessThan(tree.indexOf("Recent transactions"));
});

it("applies an inclusive custom trend range to the API instead of slicing six months",async()=>{
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 await fireEvent.press(screen.getByRole("button",{name:"Choose trend date range"}));
 await fireEvent.changeText(screen.getByLabelText("From date"),"2026-10-01");
 await fireEvent.changeText(screen.getByLabelText("To date"),"2026-11-15");
 await fireEvent.press(screen.getByText("Apply dates"));
 await waitFor(()=>expect(mockInsights).toHaveBeenCalledWith(expect.objectContaining({from:"2026-09-30T22:00:00.000Z",to:"2026-11-15T22:00:00.000Z",granularity:"week"})));
});

it("shows no company logos on the balance card or the wallet tiles",async()=>{
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 expect(screen.container.queryAll((node)=>node.type==="Image")).toHaveLength(0);
});

it("omits balance status and empty comparison messages from the Home hero",async()=>{
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 const hero=within(screen.getByTestId("balance-card"));
 expect(hero.queryByText("Confirmed")).toBeNull();
 expect(hero.queryByText(/No comparable balance|Loading balance trend|Balance comparison unavailable|Balance trend unavailable/)).toBeNull();
});

it("shows recent activity and loaded wallets while fallback balance is still pending", async () => {
  mockBalance.mockReturnValue(new Promise(() => {}));
  await renderHome();
  expect(await screen.findByText("Live merchant 1")).toBeTruthy();
  expect((await screen.findAllByText("Real MoMo wallet")).length).toBeGreaterThan(0);
  expect(screen.getAllByText("RWF 14,416").length).toBeGreaterThan(0);
});

it.each([true,false])("offers Pay when it is on, and Request only when requests are on (%s)",async(requestsOn)=>{
 const chrome={compact:false,home:true,onTabs:true,payOn:true,requestsOn,assistedOn:false,payConfig:null,keyboardHeight:0,compactProgress:null,awayProgress:null,setCompact:()=>{}};
 await render(<NavigationChromeContext.Provider value={chrome}><PrivacyProvider><Home /></PrivacyProvider></NavigationChromeContext.Provider>);
 await screen.findAllByText("Real MoMo wallet");
 await fireEvent.press(screen.getByRole("button",{name:"Pay"}));
 expect(router.push).toHaveBeenLastCalledWith("/pay-sheet");
 if(requestsOn){await fireEvent.press(screen.getByRole("button",{name:"Request payment"}));expect(router.push).toHaveBeenLastCalledWith("/request-new");}
 else expect(screen.queryByRole("button",{name:"Request payment"})).toBeNull();
 await fireEvent.press(screen.getByRole("button",{name:"Add transaction to Real MoMo wallet"}));
 expect(router.push).toHaveBeenLastCalledWith({pathname:"/add-transaction",params:{accountId:"a"}});
});
it("moves the record button into Quick transfer, where a person opens the amount pad",async()=>{
 const chrome={compact:false,home:true,onTabs:true,payOn:true,requestsOn:true,assistedOn:true,payConfig:null,keyboardHeight:0,compactProgress:null,awayProgress:null,setCompact:()=>{}};
 mockQuick.mockResolvedValue([{key:"pay_person:250781234567",kind:"pay_person",name:"Claire Uwase",number:"078 123 4567",trusted:false}]);
 await render(<NavigationChromeContext.Provider value={chrome}><PrivacyProvider><Home /></PrivacyProvider></NavigationChromeContext.Provider>);
 await fireEvent.press(await screen.findByRole("button",{name:"Claire Uwase"}));
 expect(router.push).toHaveBeenLastCalledWith({pathname:"/pay-new",params:{type:"pay_person",contact:"pay_person:250781234567"}});
 expect(within(screen.getByTestId("balance-card")).queryByRole("button",{name:/Add transaction/})).toBeNull();
 await fireEvent.press(screen.getByRole("button",{name:"Add transaction to Real MoMo wallet"}));
 expect(router.push).toHaveBeenLastCalledWith({pathname:"/add-transaction",params:{accountId:"a"}});
});
it("shows the monthly report banner until it is opened",async()=>{
 mockReport.mockResolvedValue({id:"s1",periodLabel:"October 2026"});
 await renderHome();
 await fireEvent.press(await screen.findByRole("button",{name:"Your monthly report for October 2026 is ready. Open it"}));
 expect(router.push).toHaveBeenLastCalledWith("/statements");
 expect(mockAck).toHaveBeenCalledWith("u1","w1","s1");
 expect(screen.queryByTestId("monthly-report-banner")).toBeNull();
});
it("shows no Pay button on the balance card when Pay is off",async()=>{
 await renderHome();await screen.findAllByText("Real MoMo wallet");
 expect(screen.queryByRole("button",{name:"Pay"})).toBeNull();
});
describe("Android Automatic Tracking invite", () => {
  beforeEach(()=>{mockEngine.supported=true;jest.replaceProperty(Platform,"OS","android");});
  afterEach(()=>jest.restoreAllMocks());
  it.each([
    ["setup_required","Set up Automatic Tracking"],
    ["permission_required","Finish setup"],
    ["reauthentication_required","Connect again"],
  ])("invites the person while the engine reports %s",async(state,button)=>{
    mockCapture.mockResolvedValue({state});
    await renderHome();
    await fireEvent.press(await screen.findByRole("button",{name:button}));
    expect(router.push).toHaveBeenCalledWith("/connect");
  });
  it.each(["active","degraded","send_failed_permanent"])("is gone when nothing is left to set up (%s)",async(state)=>{
    mockCapture.mockResolvedValue({state});
    await renderHome(); await screen.findByText("Live merchant 1");
    expect(mockCapture).toHaveBeenCalled();
    expect(screen.queryByText(/Automatic Tracking|Track your mobile money/)).toBeNull();
  });
  it("is not shown where there is no capture engine",async()=>{
    mockEngine.supported=false;
    await renderHome(); await screen.findByText("Live merchant 1");
    expect(mockCapture).not.toHaveBeenCalled();
  });
});

describe("asking for a balance on the card", () => {
  const unavailable = { status: "unavailable", amountMinor: null, asOf: null, basis: null, reasons: ["no_baseline"] };
  it("offers to add a wallet and its balance when there is no wallet", async () => {
    mockWallets.mockResolvedValue({ ok: true, workspaceId: "w1", wallets: [] });
    await renderHome();
    await fireEvent.press(await screen.findByRole("button", { name: "Add your balance" }));
    expect(router.push).toHaveBeenLastCalledWith("/set-balance");
  });
  it("asks for the balance of a wallet that has none, instead of a bare dash", async () => {
    mockWallets.mockResolvedValue({ ok: true, workspaceId: "w1", wallets: [{ ...wallet, balance: unavailable }] });
    await renderHome();
    await fireEvent.press(await screen.findByRole("button", { name: "Add your balance for Real MoMo wallet" }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: "/set-balance", params: { accountId: "a" } });
  });
  it("offers an update when the balance is out of date", async () => {
    mockWallets.mockResolvedValue({ ok: true, workspaceId: "w1", wallets: [{ ...wallet, balance: { ...wallet.balance, status: "stale", basis: "manual", reasons: ["baseline_old"] } }] });
    await renderHome();
    await fireEvent.press(await screen.findByRole("button", { name: "Update your balance for Real MoMo wallet" }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: "/set-balance", params: { accountId: "a" } });
  });
  it("asks nothing when the balance is current, or over the fallback figure", async () => {
    const view = await renderHome();
    await screen.findAllByText("RWF 14,416");
    expect(screen.queryByTestId("balance-prompt")).toBeNull();
    await view.unmount();
    mockWallets.mockResolvedValue({ ok: false, message: "Wallets are unavailable." });
    mockBalance.mockResolvedValue({ amountRwf: 5000, asOfIso: "2026-11-19T06:47:00Z" });
    await renderHome();
    await screen.findByText("Last reported balance");
    expect(screen.queryByTestId("balance-prompt")).toBeNull();
  });
  it("asks nothing while it can't tell whether there is a wallet", async () => {
    mockWallets.mockResolvedValue({ ok: false, message: "Wallets are unavailable." });
    mockBalance.mockResolvedValue(null);
    await renderHome();
    await screen.findByText("Live merchant 1");
    expect(screen.queryByTestId("balance-prompt")).toBeNull();
  });
});
