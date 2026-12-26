import {Alert} from 'react-native';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react-native';
import Create from '@/app/(app)/statement-create';
import Settings from '@/app/(app)/report-settings';
import {router,resetRouterMock} from '@/test/router-mock';
const mockQuote=jest.fn(),mockOptions=jest.fn(),mockPreview=jest.fn(),mockGenerate=jest.fn(),mockPrefs=jest.fn(),mockSave=jest.fn(),mockSaveAi=jest.fn();
jest.mock('expo-router',()=>jest.requireActual('@/test/router-mock'));
jest.mock('@/features/spaces/ActiveSpaceProvider',()=>({useActiveSpace:()=>({activeId:'w1',active:{name:'Personal'}})}));
jest.mock('@/api/mobile-api',()=>({fetchCreditQuote:(s:string,u?:number)=>mockQuote(s,u)}));
jest.mock('@/features/statements/generation',()=>({fetchDocumentOptions:()=>mockOptions(),previewDocument:(d:unknown)=>mockPreview(d),generateDocument:(d:unknown)=>mockGenerate(d),fetchReportPreferences:()=>mockPrefs(),saveReportPreferences:(p:unknown)=>mockSave(p),saveAiInsights:(on:boolean,by?:string)=>mockSaveAi(on,by)}));
const totals={currency:'RWF',openingBalanceMinor:null,closingBalanceMinor:null,totalCreditsMinor:50000,totalDebitsMinor:10000,totalFeesMinor:200,transactionCount:3,reconciles:null};
beforeEach(()=>{resetRouterMock();mockQuote.mockReset();mockQuote.mockResolvedValue({ok:true,quote:null,description:"This isn't available yet.",payable:false});[mockOptions,mockPreview,mockGenerate,mockPrefs,mockSave,mockSaveAi].forEach(m=>m.mockReset());mockOptions.mockResolvedValue({ok:true,value:{timezone:'Africa/Kigali',sources:[{id:'source-1',label:'My MoMo',currency:'RWF'}]}});mockPreview.mockResolvedValue({ok:true,value:{periodLabel:'October 2026',timezone:'Africa/Kigali',scope:'all_accounts',totals:[totals],warnings:['No opening balance available'],adjustments:[],coverageLabel:'Recorded activity',filterSummary:null}});mockGenerate.mockResolvedValue({ok:true,value:{id:'st-1',reference:'OL-ST-1'}});mockPrefs.mockResolvedValue({ok:true,value:{dailyReportEnabled:false,emailEnabled:false,timezone:'Africa/Kigali',generationTime:'00:05',deliveryTime:'07:00',deliveryEmail:'person@example.test'}});mockSave.mockResolvedValue({ok:true,value:true});mockSaveAi.mockResolvedValue({ok:true,value:true});});
const prefs=(extra:object)=>({ok:true,value:{dailyReportEnabled:false,emailEnabled:false,timezone:'Africa/Kigali',generationTime:'00:05',deliveryTime:'07:00',deliveryEmail:'person@example.test',...extra}});
it('reviews canonical totals and generates only after explicit submission with the same request token',async()=>{
 await render(<Create/>);await screen.findByText('Accounts');
 expect(mockGenerate).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByText('Review statement'));
 await screen.findByText('October 2026');expect(screen.getByText('RWF 50,000')).toBeTruthy();expect(screen.getByText('No opening balance available')).toBeTruthy();
 const draft=mockPreview.mock.calls[0][0];expect(draft).toMatchObject({sourceIds:[],preset:'last_month',timezone:'Africa/Kigali'});
 mockGenerate.mockResolvedValueOnce({ok:false,message:'Connection interrupted'});
 await fireEvent.press(screen.getByText('Generate PDF & CSV'));await screen.findByText('Connection interrupted');
 await fireEvent.press(screen.getByText('Generate PDF & CSV'));await screen.findByText('Statement requested');
 expect(mockGenerate.mock.calls.map(c=>c[0].clientToken)).toEqual([draft.clientToken,draft.clientToken]);
 await fireEvent.press(screen.getByText('View statements'));expect(router.replace).toHaveBeenCalledWith('/statements');
});
it('rejects an inverted custom range without sending a preview request',async()=>{
 await render(<Create/>);await screen.findByText('Accounts');await fireEvent.press(screen.getByRole('button',{name:'Custom dates'}));await fireEvent.changeText(screen.getByLabelText('From date'),'2026-11-20');await fireEvent.changeText(screen.getByLabelText('Through date'),'2026-11-01');await fireEvent.press(screen.getByText('Review statement'));expect(await screen.findByText(/Choose valid start/)).toBeTruthy();expect(mockPreview).not.toHaveBeenCalled();
});
it('shows access failures instead of enabling generation',async()=>{
 mockOptions.mockResolvedValue({ok:false,message:'You cannot generate in this Space.'});await render(<Create/>);expect(await screen.findByText('You cannot generate in this Space.')).toBeTruthy();expect(screen.queryByText('Review statement')).toBeNull();
});
it('loads saved schedule settings and writes only on Save',async()=>{
 await render(<Settings/>);await screen.findByLabelText('Scheduled summaries');expect(mockSave).not.toHaveBeenCalled();await fireEvent(screen.getByLabelText('Scheduled summaries'),'valueChange',true);await fireEvent.changeText(screen.getByLabelText('Generate at (HH:MM)'),'06:30');await fireEvent.press(screen.getByText('Save schedule'));await screen.findByText('Schedule saved.');expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({dailyReportEnabled:true,generationTime:'06:30',emailEnabled:false}));
});
describe('AI Insights asks before sharing figures',()=>{
 const answer=async(label:string)=>{const alert=jest.spyOn(Alert,'alert').mockImplementation(()=>{});await render(<Settings/>);await fireEvent(await screen.findByLabelText('AI Insights'),'valueChange',true);expect(alert.mock.calls[0][0]).toBe('Share report figures with Anthropic?');expect(screen.getByLabelText('AI Insights').props.value).toBe(false);const button=alert.mock.calls[0][2]?.find(b=>b.text===label);await act(async()=>{button?.onPress?.();});alert.mockRestore();};
 const value=()=>screen.getByLabelText('AI Insights').props.value;
 it('Not now leaves it off and sends nothing',async()=>{await answer('Not now');expect(value()).toBe(false);expect(mockSaveAi).not.toHaveBeenCalled();});
 it('Allow saves at once, without Save schedule, and names the company',async()=>{await answer('Allow');await screen.findByText('AI Insights is on. Saved.');expect(value()).toBe(true);expect(mockSaveAi).toHaveBeenCalledWith(true,'anthropic');expect(mockSave).not.toHaveBeenCalled();});
 it('is still on when the page is opened again',async()=>{mockPrefs.mockResolvedValue(prefs({includeAiAnalysis:true}));await render(<Settings/>);expect((await screen.findByLabelText('AI Insights')).props.value).toBe(true);});
 it('turning it off saves at once and does not ask',async()=>{mockPrefs.mockResolvedValue(prefs({includeAiAnalysis:true}));const alert=jest.spyOn(Alert,'alert').mockImplementation(()=>{});await render(<Settings/>);await fireEvent(await screen.findByLabelText('AI Insights'),'valueChange',false);await screen.findByText('AI Insights is off. Saved.');expect(alert).not.toHaveBeenCalled();expect(mockSaveAi).toHaveBeenCalledWith(false,undefined);alert.mockRestore();});
 it('goes back to off and says why when the server refuses',async()=>{mockSaveAi.mockResolvedValue({ok:false,message:'AI Insights are included with Personal Plus only.'});await answer('Allow');await screen.findByText('AI Insights are included with Personal Plus only.');expect(value()).toBe(false);});
 it('goes back to off when the connection fails',async()=>{mockSaveAi.mockRejectedValue(new Error('down'));await answer('Allow');await screen.findByText(/Check your connection/);expect(value()).toBe(false);});
 it('on a plan without it, says so instead of asking to share figures',async()=>{mockPrefs.mockResolvedValue(prefs({aiInsightsAvailable:false}));await render(<Settings/>);expect(await screen.findByText(/plan doesn't include AI Insights/)).toBeTruthy();expect(screen.getByLabelText('AI Insights').props.disabled).toBe(true);});
});
it('does not save when preference loading failed',async()=>{mockPrefs.mockResolvedValue({ok:false,message:'Settings unavailable'});await render(<Settings/>);await waitFor(()=>expect(screen.getByText('Settings unavailable')).toBeTruthy());expect(screen.queryByText('Save schedule')).toBeNull();});

const quote=(funding:string,balance:number)=>({ok:true,payable:funding==='credits',description:'',quote:{service:'pdf_statement',label:'Standard PDF statement',enabled:true,plan:'free',funding,creditCost:5,balance,allowanceIncluded:null,allowanceUsed:0,periodResetsAt:'2027-01-01'}});
describe('statement price before Generate (OneLedger Credits)',()=>{
 it('credits off: no price line and Generate still works (statements run free)',async()=>{
  await render(<Create/>);await screen.findByText('Accounts');await fireEvent.press(screen.getByText('Review statement'));await screen.findByText('October 2026');
  expect(mockQuote).toHaveBeenCalledWith('pdf_statement',2);expect(screen.queryByTestId('statement-credit-quote')).toBeNull();expect(screen.queryByText("This isn't available yet.")).toBeNull();
  await fireEvent.press(screen.getByText('Generate PDF & CSV'));await screen.findByText('Statement requested');
 });
 it('quotes one unit for a standard statement of exactly one account, two for a detailed one',async()=>{
  await render(<Create/>);await screen.findByText('Accounts');await fireEvent.press(screen.getByText('My MoMo · RWF'));await fireEvent.press(screen.getByText('Review statement'));await screen.findByText('October 2026');
  expect(mockQuote).toHaveBeenLastCalledWith('pdf_statement',1);
  await fireEvent.press(screen.getByText('Edit details'));await fireEvent.press(screen.getByText('Detailed'));await fireEvent.press(screen.getByText('Review statement'));await screen.findByText('October 2026');
  expect(mockQuote).toHaveBeenLastCalledWith('pdf_statement',2);
 });
 it('a failed price check never blocks a statement',async()=>{
  mockQuote.mockResolvedValue({ok:false,message:'Couldn\'t load the price.'});
  await render(<Create/>);await screen.findByText('Accounts');await fireEvent.press(screen.getByText('Review statement'));await screen.findByText('October 2026');
  await fireEvent.press(screen.getByText('Generate PDF & CSV'));await screen.findByText('Statement requested');
 });
 it('credits on: shows the price before Generate',async()=>{
  mockQuote.mockResolvedValue(quote('credits',12));
  await render(<Create/>);await screen.findByText('Accounts');await fireEvent.press(screen.getByText('Review statement'));
  expect(await screen.findByText('Costs 5 credits. You have 12 credits.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Generate PDF & CSV'));await screen.findByText('Statement requested');
 });
 it('credits on but not enough: shows why and does not generate',async()=>{
  mockQuote.mockResolvedValue(quote('insufficient',3));
  await render(<Create/>);await screen.findByText('Accounts');await fireEvent.press(screen.getByText('Review statement'));
  expect(await screen.findByText('Needs 5 credits. You have 3 credits.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Generate PDF & CSV'));expect(mockGenerate).not.toHaveBeenCalled();
 });
});
