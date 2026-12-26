import { bearerGet,bearerPost,failureForOutcome,failureForStatus } from "@/api/bearer";
import { isPlanRefusal } from "@/features/plan/limit-message";
import { bearerText,knownText,thingName } from "@/features/bills/server-words";
import { getMessages } from "@/i18n/messages";
// Server refusals are free sentences: translate the known ones, keep the rest.
const because=(message:unknown):{plan?:true}=>isPlanRefusal(message)?{plan:true}:{};
const refusal=(message:string)=>knownText(p=>p.statements.serverErrors,knownText(p=>p.statements.failures,message));
export type StatementDraft={statementType:"standard"|"detailed";preset:"this_month"|"last_month"|"last_3_months"|"last_6_months"|"last_12_months"|"custom";timezone:string;sourceIds:string[];clientToken:string;fromDateKey?:string;toDateKey?:string;filters?:{direction?:"in"|"out";category?:string;merchant?:string}};
export type DocumentOptions={sources:{id:string;label:string;currency:string}[];timezone:string};
export type PreviewTotal={currency:string;openingBalanceMinor:number|null;closingBalanceMinor:number|null;totalCreditsMinor:number;totalDebitsMinor:number;totalFeesMinor:number;transactionCount:number;reconciles:boolean|null};
export type DocumentPreview={periodLabel:string;timezone:string;statementType:string;scope:string;totals:PreviewTotal[];warnings:string[];coverageLabel:string;adjustments:string[];filterSummary:string|null};
export type Result<T>={ok:true;value:T}|{ok:false;message:string;/** The Space's plan or credits are why. */plan?:true};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const strings=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(x=>typeof x==='string');
const amount=(v:unknown)=>v===null||typeof v==='number'&&Number.isSafeInteger(v);
export function parseDocumentPreview(v:unknown):DocumentPreview|null{
 if(!record(v)||typeof v.periodLabel!=='string'||typeof v.timezone!=='string'||typeof v.coverageLabel!=='string'||!strings(v.warnings)||!strings(v.adjustments)||!Array.isArray(v.totals))return null;
 if(!v.totals.every(t=>record(t)&&typeof t.currency==='string'&&[t.openingBalanceMinor,t.closingBalanceMinor].every(amount)&&[t.totalCreditsMinor,t.totalDebitsMinor,t.totalFeesMinor,t.transactionCount].every(x=>typeof x==='number'&&Number.isSafeInteger(x))))return null;
 return v as unknown as DocumentPreview;
}
async function request<T>(path:string,body:unknown|undefined,parse:(v:Record<string,unknown>)=>T|null):Promise<Result<T>>{
 let r:Awaited<ReturnType<typeof bearerGet>>;
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),body===undefined?30000:75000);
 try{r=body===undefined?await bearerGet(path,controller.signal):await bearerPost(path,body,controller.signal);}catch{return {ok:false,message:getMessages().planning.statements.connectFailed};}finally{clearTimeout(timeout);}
 if(r.kind!=='response')return {ok:false,message:bearerText(failureForOutcome(r,thingName('documents')).message,'documents')};
 if(r.status!==200)return {ok:false,...because(record(r.body)?r.body.message:null),message:record(r.body)&&typeof r.body.message==='string'?refusal(r.body.message):bearerText(failureForStatus(r.status,thingName('documents')).message,'documents')};
 if(!record(r.body)||r.body.ok!==true)return {ok:false,message:getMessages().planning.statements.documentUnreadable};
 const result=r.body.result;
 if(record(result)&&result.ok===false)return {ok:false,...because(result.message),message:typeof result.message==='string'?refusal(result.message):getMessages().planning.statements.actionUnavailable};
 const value=parse(r.body);return value===null?{ok:false,message:getMessages().planning.statements.incomplete}:{ok:true,value};
}
export const fetchDocumentOptions=()=>request<DocumentOptions>('/api/mobile/statements/generate',undefined,b=>{
 const r=b.result;if(!record(r)||r.ok!==true||!Array.isArray(r.sources)||typeof r.timezone!=='string'||!r.sources.every(s=>record(s)&&typeof s.id==='string'&&typeof s.label==='string'&&typeof s.currency==='string'))return null;return {sources:r.sources as DocumentOptions['sources'],timezone:r.timezone};
});
export const previewDocument=(draft:StatementDraft)=>request('/api/mobile/statements/generate',{action:'preview',request:draft},b=>record(b.result)?parseDocumentPreview(b.result.preview):null);
export const generateDocument=(draft:StatementDraft)=>request('/api/mobile/statements/generate',{action:'generate',request:draft},b=>record(b.result)&&b.result.ok===true&&typeof b.result.id==='string'&&typeof b.result.statementId==='string'?{id:b.result.id,reference:b.result.statementId}:null);
export type ReportPreferences={dailyReportEnabled:boolean;timezone:string;generationTime:string;emailEnabled:boolean;deliveryTime:string;deliveryEmail:string;includeAiAnalysis?:boolean;/** False when the Space's plan doesn't have AI Insights. */aiInsightsAvailable?:boolean};
export const fetchReportPreferences=()=>request<ReportPreferences>('/api/mobile/reports/preferences',undefined,b=>{
 const p=b.preferences;if(!record(p)||typeof p.dailyReportEnabled!=='boolean'||typeof p.emailEnabled!=='boolean'||![p.timezone,p.generationTime,p.deliveryTime,p.deliveryEmail].every(x=>typeof x==='string'))return null;return p as ReportPreferences;
});
/** The schedule and email only. AI Insights has its own save, below, and the server keeps it as it is. */
export const saveReportPreferences=({dailyReportEnabled,timezone,generationTime,emailEnabled,deliveryTime,deliveryEmail}:ReportPreferences)=>request('/api/mobile/reports/preferences',{dailyReportEnabled,timezone,generationTime,emailEnabled,deliveryTime,deliveryEmail},b=>record(b.result)&&b.result.ok===true?true:null);
/** Saves the AI Insights switch alone. `consentProvider` is the AI company named in the notice just accepted. */
export const saveAiInsights=(on:boolean,consentProvider?:"anthropic")=>request('/api/mobile/reports/preferences',{aiInsights:{on,consentProvider}},b=>record(b.result)&&b.result.ok===true?true:null);
