import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {redact} from '../errors.js';
import {validateFrozenThermalDataset,type ThermalDataset,type ThermalDocument} from './thermal.ts';
import {validateFeatureCandidate,type FeatureCandidate} from './patent-features.ts';
import {createPatentRepositoryService} from './patent-repository.ts';
import {buildFeaturePrompt,createXaiFeatureAdapter,DEFAULT_FEATURE_MODEL,FEATURE_PRICE,FEATURE_PROMPT_VERSION,estimateCost,sha,type FeatureProviderAdapter,type ProviderUsage} from './feature-llm-provider.ts';
import {atomicWriteJson,withFileLock} from './file-lock.js';

const SCHEMA='patent-feature-llm-audit-v1',TOTAL_CAP_USD=5,MAX_BATCH=3,MAX_OUTPUT=4096,MAX_PROMPT_BYTES=50000;
type Attempt={attemptId:string;publicationNumber:string;sourceUrl:string;sourceDatasetId:string;documentVersion:string;documentHash:string;claimSection:'Claim 1';inputHash:string;promptVersion:string;promptHash:string;provider:string;model:string;resolvedModel:string|null;maxOutputTokens:number;timeoutMs:number;startedAt:string;finishedAt:string|null;status:'reserved'|'completed'|'unparseable'|'validation_failed'|'provider_failed'|'unknown'|'cancelled';reservedUsd:number;estimatedCostUsd:number;costKind:'actual_cost'|'estimated_cost'|'unknown';costUsd:number|null;usage:ProviderUsage|null;httpStatus:number|null;responseStatus:string|null;attempts:number;rawResponse:string|null;parsedCandidate:FeatureCandidate|null;schemaValid:boolean|null;validation:ReturnType<typeof validateFeatureCandidate>|null;repositoryRecordId:string|null;errorCode:string|null;reconciliation?:{reviewer:string;note:string;at:string;verifiedCostUsd:number}};
type State={schemaVersion:typeof SCHEMA;attempts:Attempt[]};
type Plan={publicationNumber:string;documentHash:string;inputHash:string;promptHash:string;prompt:string;estimatedInputTokens:number;estimatedCostUsd:number;reservedUsd:number};
type Quote={quoteId:string;createdAt:number;expiresAt:number;plans:Plan[];bindingHash:string;keyFingerprint:string;estimatedCostUsd:number;reservedUsd:number};
const money=(value:number)=>Math.ceil(value*1e8)/1e8;
const configuredNumber=(value:string|undefined,fallback:number,min:number,max:number)=>{const n=value===undefined?fallback:Number(value);if(!Number.isFinite(n)||n<min||n>max)throw new Error('INVALID_FEATURE_LLM_CONFIG');return n;};


export function createFeatureLlmService(options:{datasetPath?:string;repositoryStorePath?:string;featureStorePath?:string;storePath?:string;repositoryService?:ReturnType<typeof createPatentRepositoryService>;provider?:FeatureProviderAdapter;fetchImpl?:typeof fetch;getKey?:()=>string|undefined;now?:()=>number;perRunCapUsd?:number;timeoutMs?:number;maxOutputTokens?:number}={}){
  const datasetPath=options.datasetPath??process.env.PATENT_THERMAL_DATA??fileURLToPath(new URL('../../data/smart-device-thermal-v1.3.json',import.meta.url));
  const storePath=options.storePath??process.env.PATENT_FEATURE_LLM_AUDIT_STORE??fileURLToPath(new URL('../../data/patent-feature-llm-v1/state.json',import.meta.url));
  const provider=options.provider??createXaiFeatureAdapter({fetchImpl:options.fetchImpl});
  const getKey=options.getKey??(()=>process.env.XAI_API_KEY);
  const now=options.now??Date.now;
  const perRunCapUsd=options.perRunCapUsd??configuredNumber(process.env.PATENT_FEATURE_LLM_RUN_CAP_USD,0.10,0.001,1);
  const timeoutMs=options.timeoutMs??configuredNumber(process.env.PATENT_FEATURE_LLM_TIMEOUT_MS,45000,1000,120000);
  const maxOutputTokens=options.maxOutputTokens??configuredNumber(process.env.PATENT_FEATURE_LLM_MAX_OUTPUT_TOKENS,MAX_OUTPUT,512,MAX_OUTPUT);
  const repository=options.repositoryService??createPatentRepositoryService({datasetPath,storePath:options.repositoryStorePath,featureStorePath:options.featureStorePath});
  let quote:Quote|null=null,authorization:{id:string;nonce:string;quote:Quote;expiresAt:number}|null=null,busy=false;
  const dataset=async()=>{const d=JSON.parse(await readFile(datasetPath,'utf8')) as ThermalDataset;validateFrozenThermalDataset(d);return d;};
  const read=async():Promise<State>=>{try{const s=JSON.parse(await readFile(storePath,'utf8')) as State;if(s.schemaVersion!==SCHEMA)throw new Error('FEATURE_LLM_AUDIT_VERSION_CONFLICT');return s;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {schemaVersion:SCHEMA,attempts:[]};throw e;}};
  const update=async<T>(fn:(state:State)=>T|Promise<T>):Promise<T>=>withFileLock(storePath,async()=>{const state=await read(),result=await fn(state);await atomicWriteJson(storePath,state);return result;});
  const select=async(ids:unknown)=>{const d=await dataset();if(!Array.isArray(ids)||!ids.length||ids.length>MAX_BATCH||ids.some(x=>typeof x!=='string'||!/^EP\d{7,10}[A-Z]\d{1,2}$/.test(x))||new Set(ids).size!==ids.length)throw new Error('INVALID_LLM_BATCH_SELECTION');const docs=ids.map(id=>d.entries.find(x=>x.publicationNumber===id));if(docs.some(x=>!x))throw new Error('DOCUMENT_NOT_IN_FROZEN_DATASET');return {dataset:d,docs:docs as ThermalDocument[]};};
  const plans=async(ids:unknown)=>{const {docs}=await select(ids),prepared:Plan[]=[];for(const doc of docs){if(!doc.independentClaims[0]?.trim())throw new Error(`CLAIM_1_UNAVAILABLE: ${doc.publicationNumber}`);const input=buildFeaturePrompt(doc),bytes=Buffer.byteLength(input.prompt,'utf8');if(bytes>MAX_PROMPT_BYTES)throw new Error(`CLAIM_INPUT_TOO_LARGE: ${doc.publicationNumber}`);const estimatedInputTokens=bytes*2,estimatedCostUsd=money(estimateCost(DEFAULT_FEATURE_MODEL,estimatedInputTokens,maxOutputTokens)),reservedUsd=money(Math.max(0.01,estimatedCostUsd*2));prepared.push({...input,publicationNumber:doc.publicationNumber,documentHash:doc.contentHash,estimatedInputTokens,estimatedCostUsd,reservedUsd});}return prepared;};
  const spent=(state:State)=>state.attempts.reduce((n,x)=>n+(x.costUsd??(x.status==='reserved'||x.status==='unknown'?x.reservedUsd:0)),0);
  const binding=(selected:Plan[])=>sha(JSON.stringify({provider:provider.id,model:provider.model,priceVersion:FEATURE_PRICE.version,plans:selected.map(({publicationNumber,documentHash,inputHash,promptHash,estimatedCostUsd,reservedUsd})=>({publicationNumber,documentHash,inputHash,promptHash,estimatedCostUsd,reservedUsd}))}));
  const repeated=(state:State,p:Plan)=>state.attempts.some(x=>x.publicationNumber===p.publicationNumber&&x.documentHash===p.documentHash&&x.promptHash===p.promptHash&&x.model===provider.model&&x.status!=='cancelled');
  const budgetCheck=(state:State,selected:Plan[])=>{if(state.attempts.some(x=>x.status==='unknown'||x.status==='reserved'))throw new Error('UNKNOWN_OR_OUTSTANDING_COST_BLOCKS_NEW_RUN');if(selected.some(p=>repeated(state,p)))throw new Error('LLM_EXTRACTION_ALREADY_ATTEMPTED');const reservedUsd=money(selected.reduce((n,p)=>n+p.reservedUsd,0));if(reservedUsd>perRunCapUsd)throw new Error('PER_RUN_BUDGET_EXCEEDED');if(spent(state)+reservedUsd>TOTAL_CAP_USD)throw new Error('TOTAL_BUDGET_EXCEEDED');return reservedUsd;};
  const publicState=async()=>{const state=await read();return {provider:provider.id,model:provider.model,keyConfigured:Boolean(getKey()),maxBatch:MAX_BATCH,perRunCapUsd,totalCapUsd:TOTAL_CAP_USD,spentOrOutstandingUsd:money(spent(state)),attempts:state.attempts.map(({rawResponse,parsedCandidate,validation,...a})=>({...a,rawResponseAvailable:rawResponse!==null,schemaValid:validation?.schemaValid??a.schemaValid,validationAccepted:validation?.accepted??null,diagnostics:validation?.diagnostics??[]})),price:FEATURE_PRICE,costWarning:'Reservation is not a provider billing hard limit; provider usage estimate is not a confirmed invoice.'};};
  const preflight=async(ids:unknown)=>{if(provider.id!=='xai'||provider.model!==DEFAULT_FEATURE_MODEL)throw new Error('UNPRICED_PROVIDER_MODEL');const selected=await plans(ids),state=await read(),reservedUsd=budgetCheck(state,selected),estimatedCostUsd=money(selected.reduce((n,p)=>n+p.estimatedCostUsd,0));const bindingHash=binding(selected);quote={quoteId:randomUUID(),createdAt:now(),expiresAt:now()+120000,plans:selected,bindingHash,keyFingerprint:sha(getKey()??''),estimatedCostUsd,reservedUsd};authorization=null;return {quoteId:quote.quoteId,expiresAt:new Date(quote.expiresAt).toISOString(),provider:provider.id,model:provider.model,publications:selected.map(p=>({publicationNumber:p.publicationNumber,documentHash:p.documentHash,inputHash:p.inputHash,promptHash:p.promptHash,estimatedInputTokens:p.estimatedInputTokens,estimatedCostUsd:p.estimatedCostUsd,reservedUsd:p.reservedUsd})),requestCount:selected.length,estimatedCostUsd,reservedUsd,perRunCapUsd,totalCapUsd:TOTAL_CAP_USD,remainingUsd:money(TOTAL_CAP_USD-spent(state)),keyConfigured:Boolean(getKey()),pricing:FEATURE_PRICE,paid:true,externalApi:true,costKind:'estimated_cost',billingHardLimit:false};};
  const authorize=async(body:Record<string,unknown>)=>{const active=quote;if(!active||body.quoteId!==active.quoteId||body.confirmCost!==true||now()>active.expiresAt)throw new Error('EXPLICIT_COST_CONFIRMATION_REQUIRED');if(!getKey())throw new Error('XAI_API_KEY_NOT_CONFIGURED');const current=await plans(active.plans.map(p=>p.publicationNumber));if(binding(current)!==active.bindingHash||sha(getKey()??'')!==active.keyFingerprint)throw new Error('LLM_INPUT_VERSION_CONFLICT');budgetCheck(await read(),current);authorization={id:randomUUID(),nonce:randomUUID(),quote:active,expiresAt:Math.min(active.expiresAt,now()+60000)};quote=null;return {authorizationId:authorization.id,requestNonce:authorization.nonce,expiresAt:new Date(authorization.expiresAt).toISOString(),reservedUsd:active.reservedUsd,publications:current.map(p=>p.publicationNumber)};};
  const execute=async(body:Record<string,unknown>)=>{const active=authorization;if(busy||!active||body.authorizationId!==active.id||body.requestNonce!==active.nonce||now()>active.expiresAt)throw new Error('ONE_TIME_LLM_AUTHORIZATION_REQUIRED');authorization=null;busy=true;try{if(!getKey())throw new Error('XAI_API_KEY_NOT_CONFIGURED');const current=await plans(active.quote.plans.map(p=>p.publicationNumber));const currentBinding=binding(current);if(currentBinding!==active.quote.bindingHash||sha(getKey()??'')!==active.quote.keyFingerprint)throw new Error('LLM_INPUT_VERSION_CONFLICT');const {dataset:d}=await select(current.map(p=>p.publicationNumber));
    const ids=await update(state=>{budgetCheck(state,current);const created=current.map(p=>{const doc=d.entries.find(x=>x.publicationNumber===p.publicationNumber)!;const attempt:Attempt={attemptId:randomUUID(),publicationNumber:p.publicationNumber,sourceUrl:doc.sourceUrl,sourceDatasetId:`${d.name}:${d.version}`,documentVersion:doc.publicationVersion,documentHash:p.documentHash,claimSection:'Claim 1',inputHash:p.inputHash,promptVersion:FEATURE_PROMPT_VERSION,promptHash:p.promptHash,provider:provider.id,model:provider.model,resolvedModel:null,maxOutputTokens,timeoutMs,startedAt:new Date(now()).toISOString(),finishedAt:null,status:'reserved',reservedUsd:p.reservedUsd,estimatedCostUsd:p.estimatedCostUsd,costKind:'unknown',costUsd:null,usage:null,httpStatus:null,responseStatus:null,attempts:0,rawResponse:null,parsedCandidate:null,schemaValid:null,validation:null,repositoryRecordId:null,errorCode:null};state.attempts.push(attempt);return attempt.attemptId;});return created;});
    const results:Attempt[]=[];let stop=false;
    for(let i=0;i<current.length;i++){const p=current[i],id=ids[i],doc=d.entries.find(x=>x.publicationNumber===p.publicationNumber)!;
      if(stop){await update(s=>{const a=s.attempts.find(x=>x.attemptId===id)!;a.status='cancelled';a.finishedAt=new Date(now()).toISOString();});continue;}
      let response:Awaited<ReturnType<FeatureProviderAdapter['generate']>>|null=null,parsed:FeatureCandidate|null=null,validation:ReturnType<typeof validateFeatureCandidate>|null=null,errorCode:string|null=null,recordId:string|null=null;
      try{response=await provider.generate({prompt:p.prompt,maxOutputTokens,timeoutMs},getKey()!);
        await update(s=>{const a=s.attempts.find(x=>x.attemptId===id)!;a.rawResponse=response!.rawText;a.usage=response!.usage;a.httpStatus=response!.httpStatus;a.responseStatus=response!.responseStatus;a.attempts=response!.attempts;a.resolvedModel=response!.resolvedModel;});
        if(response.finishReason&&response.finishReason!=='STOP')errorCode='PROVIDER_INCOMPLETE_RESPONSE';
        else try{parsed=JSON.parse(response.rawText) as FeatureCandidate;}catch{errorCode='LLM_OUTPUT_INVALID_JSON';}
        if(parsed){validation=validateFeatureCandidate(parsed,doc);if(!validation.accepted)errorCode=validation.schemaValid?'EVIDENCE_OR_FEATURE_VALIDATION_FAILED':'FEATURE_SCHEMA_INVALID';else{try{const saved=await repository.indexLlm({publicationNumber:p.publicationNumber,documentHash:p.documentHash,provider:provider.id,model:provider.model,promptHash:p.promptHash,runConfigHash:sha(JSON.stringify({maxOutputTokens,timeoutMs,price:FEATURE_PRICE})),candidate:parsed});recordId=saved?.extractionRecordId??null;}catch{errorCode='REPOSITORY_INDEX_FAILED';}}}}
      catch(e){errorCode=e instanceof Error?e.message.split(':')[0]:'PROVIDER_UNKNOWN';stop=true;}
      const definiteRefusal=!response&&['PROVIDER_AUTH','PROVIDER_RATE_LIMIT','PROVIDER_REJECTED'].includes(errorCode??'');
      const cost=response?response.costUsd:definiteRefusal?0:null;
      const stored=await update(s=>{const a=s.attempts.find(x=>x.attemptId===id)!;a.finishedAt=new Date(now()).toISOString();a.status=!response?(definiteRefusal?'provider_failed':'unknown'):errorCode?'validation_failed':recordId?'completed':'unparseable';a.rawResponse=response?.rawText??null;a.parsedCandidate=parsed;a.schemaValid=validation?.schemaValid??null;a.validation=validation;a.repositoryRecordId=recordId;a.usage=response?.usage??null;a.costUsd=cost;a.costKind=cost===null?'unknown':response?.costKind==='actual_cost'?'actual_cost':'estimated_cost';a.httpStatus=response?.httpStatus??null;a.responseStatus=response?.responseStatus??null;a.attempts=response?.attempts??0;a.errorCode=errorCode;return structuredClone(a);});results.push(stored);
      if(stored.costKind==='unknown')stop=true;
    }
    return {attempts:results.map(({rawResponse,parsedCandidate,...a})=>({...a,rawResponseAvailable:rawResponse!==null,parsedCandidateAvailable:parsedCandidate!==null})),completed:results.filter(x=>x.status==='completed').length,validationFailures:results.filter(x=>x.status==='validation_failed').length,unknownCosts:results.filter(x=>x.costKind==='unknown').length};
  }finally{busy=false;}};
  const inspect=async(id:unknown)=>{if(typeof id!=='string')throw new Error('INVALID_ATTEMPT_ID');const attempt=(await read()).attempts.find(x=>x.attemptId===id);if(!attempt)throw new Error('ATTEMPT_NOT_FOUND');return redact(attempt,[getKey()]);};
  const reconcile=async(body:Record<string,unknown>)=>{
    const attemptId=typeof body.attemptId==='string'?body.attemptId.trim():'';
    const reviewer=typeof body.reviewer==='string'?body.reviewer.trim():'';
    const note=typeof body.note==='string'?body.note.trim():'';
    const verifiedCostUsd=Number(body.verifiedCostUsd);
    if(!attemptId||!reviewer||reviewer.length>100||!note||note.length>500||!Number.isFinite(verifiedCostUsd)||verifiedCostUsd<0||verifiedCostUsd>100)throw new Error('INVALID_RECONCILIATION_INPUT');
    const updated=await update(state=>{
      const attempt=state.attempts.find(x=>x.attemptId===attemptId);if(!attempt)throw new Error('ATTEMPT_NOT_FOUND');
      if(attempt.status!=='unknown'&&attempt.status!=='reserved'&&attempt.costKind!=='unknown')throw new Error('ATTEMPT_NOT_UNKNOWN_COST');
      const at=new Date(now()).toISOString();
      attempt.costUsd=money(verifiedCostUsd);attempt.costKind='actual_cost';
      if(attempt.status==='unknown'||attempt.status==='reserved')attempt.status='provider_failed';
      attempt.finishedAt??=at;
      attempt.reconciliation={reviewer,note,at,verifiedCostUsd:attempt.costUsd};
      return structuredClone(attempt);
    });
    return redact(updated,[getKey()]);
  };
  return {publicState,preflight,authorize,execute,inspect,reconcile};
}
