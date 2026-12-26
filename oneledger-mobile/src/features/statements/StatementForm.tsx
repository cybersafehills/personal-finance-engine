import * as Crypto from 'expo-crypto';
import {router} from 'expo-router';
import {useRef,useState} from 'react';
import {View} from 'react-native';
import {Button,Card,Chip,Text,TextField} from '@/components/ds';
import {DocumentTotals} from '@/features/documents/DocumentUI';
import {useMessages} from '@/i18n/messages';
import {serverDates} from '@/features/bills/server-words';
import {fetchCreditQuote} from '@/api/mobile-api';
import {ActionProblem,SeePlans,type Problem} from '@/features/plan/ActionProblem';
import {statementCost} from '@/features/credits/summary';
import type {QuoteResult} from '@/features/credits/quote';
import {statementPlanUnits} from '../../../../web/shared/credits';
import {generateDocument,previewDocument,type DocumentOptions,type DocumentPreview,type StatementDraft} from './generation';
const presets=['last_month','this_month','last_3_months','last_6_months','last_12_months','custom'] as const;
export function StatementForm({options}:{options:DocumentOptions}){
 const words=useMessages().planning.statements;
 
 const [source,setSource]=useState(''),[preset,setPreset]=useState<StatementDraft['preset']>('last_month'),[type,setType]=useState<StatementDraft['statementType']>('standard'),[direction,setDirection]=useState<''|'in'|'out'>(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[category,setCategory]=useState(''),[merchant,setMerchant]=useState('');
 const [cost,setCost]=useState<QuoteResult|null>(null);
 // The price is shown before Generate (OneLedger Credits), with the web's rule: only while credits are on, and a missing quote never blocks.
 const {line:costLine,blocked}=statementCost(cost);
 const [preview,setPreview]=useState<DocumentPreview|null>(null),[draft,setDraft]=useState<StatementDraft|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<Problem|null>(null),[created,setCreated]=useState<string|null>(null);const running=useRef(false);
 async function review(){
  if(running.current)return;
  if(preset==='custom'&&(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)){setError({message:words.datesInvalid});return;}
  running.current=true;setBusy(true);setError(null);
  const input:StatementDraft={statementType:type,preset,timezone:options.timezone,sourceIds:source?[source]:[],clientToken:Crypto.randomUUID(),...(preset==='custom'?{fromDateKey:from,toDateKey:to}:{}),filters:{...(direction?{direction}:{}),...(category.trim()?{category:category.trim()}:{}),...(merchant.trim()?{merchant:merchant.trim()}: {})}};
  try{const [result,quote]=await Promise.all([previewDocument(input),fetchCreditQuote('pdf_statement',statementPlanUnits(type,input.sourceIds?.length??0)).catch(()=>null)]);setCost(quote);if(result.ok){setDraft(input);setPreview(result.value);}else setError(result);}finally{running.current=false;setBusy(false);}
 }
 async function generate(){if(!draft||running.current||blocked)return;running.current=true;setBusy(true);setError(null);try{const r=await generateDocument(draft);if(r.ok)setCreated(r.value.reference);else setError(r);}finally{running.current=false;setBusy(false);}}
 if(created)return <><Card style={{gap:12}}><Text variant="heading">{words.requested}</Text><Text>{created}</Text><Text variant="caption" color="textMuted">{words.willAppear}</Text></Card><Button label={words.view} onPress={()=>router.replace('/statements')}/></>;
 if(preview)return <><Text variant="heading">{words.reviewBefore}</Text><Card style={{gap:12,padding:16}}><Text variant="bodyStrong">{serverDates(preview.periodLabel)}</Text><Text variant="caption" color="textMuted">{type==='detailed'?words.detailed:words.standard} · {source?options.sources.find(s=>s.id===source)?.label:words.allAccounts} · {preview.timezone}</Text><DocumentTotals totals={preview.totals}/><Text variant="caption" color="textMuted">{preview.coverageLabel}</Text>{preview.filterSummary?<Text variant="caption">{preview.filterSummary}</Text>:null}{[...preview.adjustments,...preview.warnings].map((w,i)=><Text key={i} variant="caption" color="attention">{w}</Text>)}</Card>{costLine?<Text variant="label" testID="statement-credit-quote">{costLine}</Text>:null}<ActionProblem problem={error}/>{blocked&&!error?<SeePlans fullWidth/>:null}<Button label={words.generate} fullWidth loading={busy} disabled={busy||blocked} onPress={generate}/><Button label={words.editDetails} variant="secondary" disabled={busy} onPress={()=>{setPreview(null);setDraft(null);setError(null);}}/><Text variant="caption" color="textMuted">{words.disclaimer}</Text></>;
 return <><Text variant="caption" color="textMuted">{words.intro}</Text><Card style={{gap:12,padding:16}}><Text variant="bodyStrong">{words.accounts}</Text><Chip label={words.allAccounts} selected={!source} onPress={()=>setSource('')}/>{options.sources.map(s=><Chip key={s.id} label={`${s.label} · ${s.currency}`} selected={source===s.id} onPress={()=>setSource(s.id)}/>)}<Text variant="bodyStrong">{words.period}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{presets.map(id=><Chip key={id} label={words.presets[id]} selected={preset===id} onPress={()=>setPreset(id)} compact/>)}</View>{preset==='custom'?<><TextField label={words.fromDate} value={from} onChangeText={setFrom} placeholder={words.datePlaceholder}/><TextField label={words.throughDate} value={to} onChangeText={setTo} placeholder={words.datePlaceholder}/></>:null}<Text variant="bodyStrong">{words.detailLevel}</Text><View style={{flexDirection:'row',gap:8}}>{(['standard','detailed'] as const).map(t=><Chip key={t} label={words[t]} selected={t===type} onPress={()=>setType(t)}/>)}</View><Text variant="bodyStrong">{words.direction}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{([['',words.allTransactions],['in',words.moneyIn],['out',words.moneyOut]] as const).map(([v,label])=><Chip key={v} label={label} selected={direction===v} onPress={()=>setDirection(v)} compact/>)}</View><TextField label={words.category} value={category} onChangeText={setCategory} maxLength={80}/><TextField label={words.merchant} value={merchant} onChangeText={setMerchant} maxLength={80}/><Text variant="caption" color="textMuted">{words.timezone(options.timezone)}</Text></Card><ActionProblem problem={error}/><Button label={words.review} fullWidth loading={busy} disabled={busy} onPress={review}/></>;
}
