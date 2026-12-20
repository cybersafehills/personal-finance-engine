import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Integrations from "@/app/(app)/integrations";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockLoad = jest.fn(), mockExport = jest.fn(), mockSave = jest.fn();
const mockSpace = {activeId:"s1",active:{id:"s1",name:"Personal",kind:"personal"}};
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({useActiveSpace:()=>mockSpace}));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1",useSession:()=>({session:{user:{id:"u1"}}})}));
jest.mock("@/features/integrations/queries", () => ({loadIntegrations:(id:string)=>mockLoad(id)}));
jest.mock("@/features/account/api", () => ({fetchExport:()=>mockExport()}));
jest.mock("@/features/account/save-export", () => ({saveExport:(...args:unknown[])=>mockSave(...args)}));
jest.mock("@/features/tracking/TrackingConsole",()=>({TrackingConsole:()=>null}));
const loaded={enabled:true,flags:{integrations:true,statements:true},accounts:[{id:"a",name:"Sample MoMo",provider:"mtn_momo",currency:"RWF",isMain:true,archived:false}]};
beforeEach(()=>{resetRouterMock();jest.clearAllMocks();mockSpace.activeId="s1";mockSpace.active={id:"s1",name:"Personal",kind:"personal"};mockLoad.mockResolvedValue(loaded);mockExport.mockResolvedValue({ok:true,filename:"oneledger-export.json",json:"{}"});mockSave.mockResolvedValue(true);});

it("shows real account data and keeps available destinations inside the app",async()=>{
  await render(<Integrations/>);await screen.findByText("Sample MoMo");
  expect(mockLoad).toHaveBeenCalledWith("s1");
  for(const[label,path]of[["Import a statement","/import-statement"],["Manage financial accounts","/accounts"],["Statements","/statements"],["Reports","/reports"],["Device sync","/sync"]]){
    await fireEvent.press(screen.getByRole("link",{name:label}));expect(router.push).toHaveBeenLastCalledWith(path);
  }
  expect(mockExport).not.toHaveBeenCalled();
});
it("shows the disabled state without offering actions",async()=>{
  mockLoad.mockResolvedValue({enabled:false,flags:{integrations:false},accounts:null});
  await render(<Integrations/>);await screen.findByText("Integrations aren’t available for this Space.");
  expect(screen.queryByRole("link",{name:"Import a statement"})).toBeNull();
});
it("retries a failed load",async()=>{
  mockLoad.mockRejectedValueOnce(new Error("offline"));
  await render(<Integrations/>);await fireEvent.press(await screen.findByRole("button",{name:"Try again"}));
  expect(await screen.findByText("Sample MoMo")).toBeTruthy();
});
it("does not report failed account reads as zero accounts",async()=>{
  mockLoad.mockResolvedValue({...loaded,accounts:null});
  await render(<Integrations/>);await screen.findByText("Couldn’t load your accounts");
  expect(screen.queryByText("0 active financial accounts")).toBeNull();
});
it("asks before exporting and reports a cancelled save honestly",async()=>{
  mockSave.mockResolvedValue(false);
  await render(<Integrations/>);await screen.findByText("Sample MoMo");
  await fireEvent.press(screen.getByRole("button",{name:"Export my data"}));expect(mockExport).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button",{name:"Cancel export"}));expect(mockExport).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button",{name:"Export my data"}));
  await fireEvent.press(screen.getByRole("button",{name:"Prepare export"}));
  expect(await screen.findByText("Export cancelled. No file was saved by this action.")).toBeTruthy();
  expect(mockSave).toHaveBeenCalledWith("oneledger-export.json","{}");
});
it("shows server export failures without starting a file share",async()=>{
  mockExport.mockResolvedValue({ok:false,message:"Please verify your sign-in again."});
  await render(<Integrations/>);await screen.findByText("Sample MoMo");
  await fireEvent.press(screen.getByRole("button",{name:"Export my data"}));await fireEvent.press(screen.getByRole("button",{name:"Prepare export"}));
  expect(await screen.findByText("Please verify your sign-in again.")).toBeTruthy();expect(mockSave).not.toHaveBeenCalled();
});
it("discards a pending export and old account rows when the Space changes",async()=>{
  let finish!:(value:unknown)=>void;mockExport.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const tree=await render(<Integrations/>);await screen.findByText("Sample MoMo");
  await fireEvent.press(screen.getByRole("button",{name:"Export my data"}));await fireEvent.press(screen.getByRole("button",{name:"Prepare export"}));
  mockSpace.activeId="s2";mockSpace.active={id:"s2",name:"Household",kind:"household"};mockLoad.mockResolvedValue({...loaded,accounts:[]});
  await tree.rerender(<Integrations/>);expect(screen.queryByText("Sample MoMo")).toBeNull();
  await act(async()=>finish({ok:true,filename:"old-user.json",json:"{}"}));expect(mockSave).not.toHaveBeenCalled();
});
