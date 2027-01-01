import {isNativeSave,restoreNativeSave,applyNativeValuePatch,compressedNativeWire,copyNativeWire} from './native-save.js?v=20261101-franchise-criteria01';
import {createServerSaveClient} from './server-save-client.js';
import {createServerDayClient} from './server-day-client.js';
// Cloud-only save transport. Never persists game state to local storage.
const API='https://baseball-empire-save.duckdns.org';
const KEY='be-cloud-session-v1';
let token=null,username='',revision=null,verified=false,baseline=null;
let gzipSaveSupported=true; // Server supports gzip request bodies and CORS Content-Encoding; fallback to uncompressed on HTTP 400/415.
let gzipRejectedStatus=null;
// Snapshot of the last server-acknowledged wire representation. Never stored locally.
let acknowledgedWireSave=null;
// JSON strings belong only to the detached acknowledged snapshot. A replaced
// baseline invalidates them; live mutable objects are serialized on every save.
let acknowledgedObjectJson=null,acknowledgedObjectJsonSource=null;
function cloudObjectJson(save){const values=new Map();for(const key of Object.keys(save||{})){const value=save[key];if(value!==null&&typeof value==='object')values.set(key,JSON.stringify(value));}return values;}
function cloudFieldJson(value,key,values){return values?.has(key)?values.get(key):JSON.stringify(value);}
let incrementalSaveSupported=true;
const deltaProtocol='be-top-level-delta-v1';
function makeCloudDelta(previous,current,serialized=null){
 if(!previous||typeof previous!=='object'||!current||typeof current!=='object')return null;
 const set=Object.create(null),unset=[];
 for(const key of Object.keys(previous))if(!Object.prototype.hasOwnProperty.call(current,key))unset.push(key);
 for(const key of Object.keys(current)){
  const value=current[key];
  if(!Object.prototype.hasOwnProperty.call(previous,key)){set[key]=value;continue;}
  const before=previous[key];
  // Shard payloads are immutable base64 strings. Compare them directly rather
  // than JSON-encoding both multi-kilobyte strings on every save.
  if(typeof value==='string'&&typeof before==='string'){if(value!==before)set[key]=value;continue;}
  if(value===before)continue;
  if(cloudFieldJson(value,key,serialized?.current)!==cloudFieldJson(before,key,serialized?.previous))set[key]=value;
 }
 return {protocol:deltaProtocol,set,unset};
}
try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s?.token&&s?.username&&Number(s.expiresAt)>Date.now()){token=s.token;username=s.username}else localStorage.removeItem(KEY)}catch(_){try{localStorage.removeItem(KEY)}catch(_){}}
function remember(){try{if(token)localStorage.setItem(KEY,JSON.stringify({token,username,expiresAt:Date.now()+6*24*60*60*1000}));else localStorage.removeItem(KEY)}catch(_){}}
function forgetCloudLogin(){
 token=null;username='';revision=null;verified=false;baseline=null;
 acknowledgedWireSave=null;acknowledgedObjectJson=null;acknowledgedObjectJsonSource=null;
 remember();
}
function cloudRetryDelay(response){
 const value=response.headers.get('Retry-After');
 if(!value)return null;
 const seconds=/^[0-9]+$/.test(value.trim())?Number(value):null;
 const serverDate=Date.parse(response.headers.get('Date')||'');
 const delay=seconds===null?Date.parse(value)-(Number.isFinite(serverDate)?serverDate:Date.now()):seconds*1000;
 return Number.isFinite(delay)&&delay>=0&&delay<Number.MAX_SAFE_INTEGER-Date.now()?delay:null;
}
// Lossless replay-event packing inside the JSON save (no Content-Encoding header).
// The live game state is never mutated; old uncompressed saves remain readable.
const replayCompressionCache=new WeakMap();
async function decodeCloudGzipText(encoded){
 if(typeof window.beDecodeSaveGzip==='function')return window.beDecodeSaveGzip(encoded);
 const binary=atob(encoded),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

async function packReplayResults(state){
 if(typeof CompressionStream!=='function'||typeof TextEncoder==='undefined'||!Array.isArray(state?.gameResults))return state;
 const games=state.gameResults;let changed=false;
 const packed=await Promise.all(games.map(async game=>{
  if(!Array.isArray(game?.broadcastEvents)||!game.broadcastEvents.length)return game;
  const events=game.broadcastEvents;
  // Validate the full event payload before reusing compressed replay data.
  const raw=JSON.stringify(events);
  const prior=replayCompressionCache.get(events);
  if(prior&&prior.raw===raw){
   if(!prior.encoded)return game;
   changed=true;if(prior.game===game&&prior.packedGame)return prior.packedGame;
   const copy={...game};delete copy.broadcastEvents;copy.bePackedBroadcastGzip=prior.encoded;
   prior.game=game;prior.packedGame=copy;return copy;
  }
  if(raw.length<1500)return game;
  try{
   const bytes=new TextEncoder().encode(raw);
   const zipped=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
   let binary='';for(let i=0;i<zipped.length;i+=8192)binary+=String.fromCharCode(...zipped.subarray(i,i+8192));
   const encoded=btoa(binary);
   const useful=encoded.length<raw.length*.85;
   if(!useful){replayCompressionCache.set(events,{raw,encoded:null});return game;}
   changed=true;const copy={...game};delete copy.broadcastEvents;copy.bePackedBroadcastGzip=encoded;
   replayCompressionCache.set(events,{raw,encoded,game,packedGame:copy});return copy;
  }catch(_){return game}
 }));
 return changed?{...state,gameResults:packed}:state;
}
async function unpackReplayResults(state){
 if(!Array.isArray(state?.gameResults))return state;
 const packed=state.gameResults.filter(g=>typeof g?.bePackedBroadcastGzip==='string');
 if(!packed.length)return state;
 if(typeof DecompressionStream!=='function')throw Error('이 저장 데이터를 불러오려면 gzip 압축 해제를 지원하는 브라우저가 필요합니다');
 await Promise.all(packed.map(async game=>{
  const events=JSON.parse(await decodeCloudGzipText(game.bePackedBroadcastGzip));
  if(!Array.isArray(events))throw Error('경기 다시보기 데이터 형식이 올바르지 않습니다');
  game.broadcastEvents=events;delete game.bePackedBroadcastGzip;
 }));return state;
}
// Split the two frequently updated archives into independently replaceable top-level
// gzip shards. The server's existing revision-checked top-level PATCH needs no changes.
// Old saves remain readable; new saves reconstruct identical arrays on load.
// Keep player shards large, but split daily game-result updates into smaller chunks.
// Existing manifests carry their original size/count, so legacy 24-game shards remain readable.
// First save after migration rewrites game-result shards; later PATCH saves can send fewer bytes.
// Four-game chunks limit repeated upload of unchanged replay data while preserving lossless manifests.
// One team per shard: unchanged clubs are not retransmitted on daily PATCH.
// Existing unsharded saves still load; manifests carry per-field chunk sizes.
// Archive arrays use small chunks; non-array legacy shapes remain untouched.
const shardArrayFields={players:16,gameResults:4,teams:1,clubNotices:20,clubTransactionArchive:20,trainingReports:20};
// Auxiliary archives may contain nested objects, not arrays; inspect their shape
// before selecting a lossless sharding strategy. Read-only diagnostics only.
const shardGzipCache=new Map();
// Only reuse game-result JSON when the simulation explicitly reports no game-result mutations.
let gameShardFastCache=null;
// Limit simultaneous gzip streams. Do not change the wire format or skip JSON
// comparisons: both are required for lossless revision-checked cloud saves.
const shardGzipConcurrency=6;
let shardGzipActive=0;
const shardGzipQueue=[];
const shardGzipMetrics={tasks:0,queued:0,waitMs:0,workMs:0,maxActive:0,fastTasks:0,nativeTasks:0};
window.beCloudGzipMetrics=shardGzipMetrics;
// A snapshot is more useful than lifetime totals when investigating one-day saves.
window.beCloudGzipSnapshot=()=>({tasks:shardGzipMetrics.tasks,queued:shardGzipMetrics.queued,waitMs:shardGzipMetrics.waitMs,workMs:shardGzipMetrics.workMs,maxActive:shardGzipMetrics.maxActive,active:shardGzipActive,pending:shardGzipQueue.length});
window.beCloudGzipSince=(before)=>{const now=window.beCloudGzipSnapshot();return {tasks:now.tasks-(before?.tasks||0),queued:now.queued-(before?.queued||0),waitMs:+(now.waitMs-(before?.waitMs||0)).toFixed(1),workMs:+(now.workMs-(before?.workMs||0)).toFixed(1),maxActive:now.maxActive,active:now.active,pending:now.pending};};
// Supply bounded work rather than eagerly creating hundreds of gzip promises.
async function mapCloudWork(items,limit,work){
 const results=new Array(items.length);let next=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
  while(next<items.length){const index=next++;results[index]=await work(items[index],index)}
 }));return results;
}
async function withShardGzipSlot(work){
 const requestedAt=performance.now();
 if(shardGzipActive>=shardGzipConcurrency){
  shardGzipMetrics.queued++;
  await new Promise(resolve=>shardGzipQueue.push(resolve));
 }
 const enteredAt=performance.now();
 shardGzipMetrics.waitMs+=enteredAt-requestedAt;
 shardGzipActive++;
 shardGzipMetrics.maxActive=Math.max(shardGzipMetrics.maxActive,shardGzipActive);
 try{return await work()}
 finally{
  shardGzipMetrics.tasks++;shardGzipMetrics.nativeTasks++;
  shardGzipMetrics.workMs+=performance.now()-enteredAt;
  shardGzipActive--;
  const next=shardGzipQueue.shift();
  if(next)next();
 }
}
const shardGzipInFlight=new Map();
async function encodeCloudShard(raw,cacheKey){
 const prior=shardGzipCache.get(cacheKey);
 if(prior?.raw===raw)return prior.encoded;
 // Native streams are costly for hundreds of small shards, especially when
 // their callbacks wait behind league JSON work. These bytes are ordinary gzip
 // and retain the same decoder, exact-content cache and revision protocol.
 if(typeof window.fflate?.gzipSync==='function'&&raw.length<=524288){
  const start=performance.now();
  try{
   const zipped=window.fflate.gzipSync(new TextEncoder().encode(raw),{level:1,mtime:0});let binary='';
   for(let i=0;i<zipped.length;i+=8192)binary+=String.fromCharCode(...zipped.subarray(i,i+8192));
   const encoded=btoa(binary);shardGzipCache.set(cacheKey,{raw,encoded});
   shardGzipMetrics.tasks++;shardGzipMetrics.fastTasks++;shardGzipMetrics.workMs+=performance.now()-start;return encoded;
  }catch(error){window.beFastGzipFallback=String(error?.message||error)}
 }
 const pending=shardGzipInFlight.get(cacheKey);
 if(pending?.raw===raw)return pending.promise;
 const promise=withShardGzipSlot(async()=>{
  const zipped=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let binary='';for(let i=0;i<zipped.length;i+=8192)binary+=String.fromCharCode(...zipped.subarray(i,i+8192));
  const encoded=btoa(binary);
  shardGzipCache.set(cacheKey,{raw,encoded});
  return encoded;
 });
 shardGzipInFlight.set(cacheKey,{raw,promise});
 try{return await promise}
 finally{if(shardGzipInFlight.get(cacheKey)?.promise===promise)shardGzipInFlight.delete(cacheKey)}
}
// Separate frequently changing counters from biographies/contracts/training history.
// Both halves are serialized and compared exactly on every save; no dirty flags.
const beDynamicPitchProfileFields=new Set(['fatigue','lastAppearance','pitchMixSeasonYear','pitchMixSeason','batterWorkload','batterRecoveryKey']);
const livePlayerFields=new Set(['conduct','community','games','plateAppearances','atBats','hits','doubles','triples','homeRuns','walks','hitByPitch','runsBattedIn','runs','strikeouts','stolenBases','caughtStealing','sacrificeBunts','sacrificeFlies','groundedIntoDoublePlays','fieldingErrors','inningsPitched','innings','wins','losses','rbi','pitchCount','earnedRuns','pitchingWins','pitchingLosses','saves','holds','pitchingStrikeouts','gamesStarted','hitsAllowed','walksAllowed','homeRunsAllowed','battersFaced','qualityStarts','blownSaves','completeGames','shutouts','totalPitches','lastAppearance','lastPitchDay','minorLastPitchDay','minorStats','registeredDays','faRegisteredDaysByYear','faLastRegistrationCountedDateByYear','lastTraining']);
function splitCloudPlayer(p){
 if(!p||typeof p!=='object'||Array.isArray(p))return {base:p,live:null};
 const base={},live={};
 const put=(out,key,value)=>{if(key==='__proto__')Object.defineProperty(out,key,{value,enumerable:true,writable:true,configurable:true});else out[key]=value;};
 for(const key of Object.keys(p))put(livePlayerFields.has(key)?live:base,key,p[key]);
 const source=base.profile;
 if(source&&typeof source==='object'&&!Array.isArray(source)){
  const profile={},dynamic={};let moving;
  for(const key of Object.keys(source)){
   if(key==='injury'||key==='fieldingPositions'||key==='playingExperience')continue;
   const value=source[key];
   if(key==='baseball'&&value&&typeof value==='object'&&!Array.isArray(value)){
    const baseball={};moving={};for(const name of Object.keys(value)){
     if(beDynamicPitchProfileFields.has(name))moving[name]=value[name];
     else put(baseball,name,value[name]);
    }
    profile.baseball=baseball;
   }else put(profile,key,value);
  }
  if(Object.prototype.hasOwnProperty.call(source,'injury'))dynamic.injury=source.injury;
  if(Object.prototype.hasOwnProperty.call(source,'fieldingPositions'))dynamic.fieldingPositions=source.fieldingPositions;
  if(Object.prototype.hasOwnProperty.call(source,'playingExperience'))dynamic.playingExperience=source.playingExperience;
  if(moving&&Object.keys(moving).length)dynamic.baseball=moving;
  if(Object.keys(dynamic).length)live.profile=dynamic;
  base.profile=profile;
 }
 return {base,live};
}
function joinCloudPlayer(base,live){
 if(live===null)return base;
 if(!base||typeof base!=='object'||!live||typeof live!=='object'||Array.isArray(base)||Array.isArray(live))throw Error('선수 분할 기록 형식 오류');
 const p={...base,...live};
 if(live.profile&&(!base.profile||typeof base.profile!=='object'||Array.isArray(base.profile)||typeof live.profile!=='object'||Array.isArray(live.profile)))throw Error('선수 프로필 분할 형식 오류');
 if(live.profile){p.profile={...base.profile,...live.profile};if(live.profile.baseball)p.profile.baseball={...base.profile?.baseball,...live.profile.baseball};}
 return p;
}
async function packCloudShards(state){
 if(typeof CompressionStream!=='function'||typeof TextEncoder==='undefined')return state;
 const targets=Object.entries(shardArrayFields).filter(([key])=>Array.isArray(state?.[key]));
 const archive=state?.clubTransactionArchive;
 const reportMap=state?.trainingReports,hasReportMap=reportMap&&Object.prototype.toString.call(reportMap)==='[object Object]';
 const yearArchive=archive&&typeof archive==='object'&&!Array.isArray(archive)&&Object.entries(archive).every(([year,items])=>/^\d{4}$/.test(year)&&Array.isArray(items));
 if(!targets.length&&!yearArchive&&!hasReportMap)return state;
 const copy={...state},manifest={version:1,fields:{}};
 const packed=await mapCloudWork(targets,1,async([key,size])=>{
  const started=performance.now();
  const array=state[key],count=Math.ceil(array.length/size);
  if(key==='players'){
   let changed=0,cacheHits=0,rawBytes=0,splitMs=0,serializeMs=0;
   // Split only one chunk at a time, rather than allocating an entire second
   // player array plus two sliced arrays for every base/live shard.
   // Exact JSON comparisons remain mandatory because players mutate in place.
   const jobs=[];
   for(let i=0;i<count;i++){
    const chunkStarted=performance.now();
    const base=[],live=[],end=Math.min(array.length,(i+1)*size);
    for(let j=i*size;j<end;j++){
     const halves=splitCloudPlayer(array[j]);
     base.push(halves.base);
     live.push(halves.live);
    }
    splitMs+=performance.now()-chunkStarted;
    for(const [group,rows] of [['base',base],['live',live]]){
     const jsonStarted=performance.now();
     const name='beShard_players_'+group+'_'+i,raw=JSON.stringify(rows);
     serializeMs+=performance.now()-jsonStarted;
     rawBytes+=raw.length;
     if(shardGzipCache.get(name)?.raw===raw)cacheHits++;else changed++;
     jobs.push([name,raw]);
    }
   }
   const gzipBefore=window.beCloudGzipSnapshot();
   const encodingStarted=performance.now();
   // Reuse byte-identical cached shards immediately. Only changed shards need
   // compression; feed those through a bounded worker pool instead of creating
   // hundreds of promises waiting in the shared gzip queue.
   const entries=new Array(jobs.length);
   const changedJobs=[];
   for(let i=0;i<jobs.length;i++){
    const [name,raw]=jobs[i],cached=shardGzipCache.get(name);
    if(cached?.raw===raw)entries[i]=[name,cached.encoded];
    else changedJobs.push(i);
   }
   let nextJob=0,playerCompressSumMs=0,playerCompressMaxMs=0,playerJobsFinished=0;
   await Promise.all(Array.from({length:Math.min(shardGzipConcurrency,changedJobs.length)},async()=>{
    while(nextJob<changedJobs.length){
     const i=changedJobs[nextJob++], [name,raw]=jobs[i],jobStarted=performance.now();
     entries[i]=[name,await encodeCloudShard(raw,name)];
     const elapsed=performance.now()-jobStarted;
     playerCompressSumMs+=elapsed;
     playerCompressMaxMs=Math.max(playerCompressMaxMs,elapsed);
     playerJobsFinished++;
    }
   }));
   const encodingMs=performance.now()-encodingStarted;
   const gzipDelta=window.beCloudGzipSince(gzipBefore);
   // Global gzip counters include other concurrent archives; use player-local
   // completed jobs for the authoritative player count.
   window.bePlayerShardDetail={chunks:count*2,changed,cacheHits,splitMs:+splitMs.toFixed(1),serializeMs:+serializeMs.toFixed(1),encodingMs:+encodingMs.toFixed(1),gzipTasks:playerJobsFinished,gzipQueued:gzipDelta.queued,gzipWaitSumMs:gzipDelta.waitMs,gzipWorkSumMs:gzipDelta.workMs,playerCompressSumMs:+playerCompressSumMs.toFixed(1),playerCompressMaxMs:+playerCompressMaxMs.toFixed(1),globalGzipTasks:gzipDelta.tasks,totalMs:+(performance.now()-started).toFixed(1)};
   return {key,size,length:array.length,count,kind:'splitRows',entries,diagnostic:{key,chunks:count*2,cacheHits,changed,rawBytes,serializeMs:+serializeMs.toFixed(1),splitMs:+splitMs.toFixed(1),encodingMs:+encodingMs.toFixed(1),ms:+(performance.now()-started).toFixed(1)}};
  }
  let cacheHits=0,changed=0,rawBytes=0,serializeMs=0,gzipMs=0,fastReused=0;
  const gameCacheReason=key==='gameResults'?{prior:!!gameShardFastCache,sameArray:gameShardFastCache?.array===array,priorLength:gameShardFastCache?.length??null,currentLength:array.length,priorVersion:gameShardFastCache?.version??null,currentVersion:window.beGameResultsRevision,sizeMatch:gameShardFastCache?.size===size}:null;
  const entries=await mapCloudWork(Array.from({length:count},(_,i)=>i),shardGzipConcurrency,async i=>{
   const serializeStart=performance.now();
   const gameFast=key==='gameResults'&&gameShardFastCache&&gameShardFastCache.array===array&&gameShardFastCache.version===window.beGameResultsRevision&&Number.isSafeInteger(window.beGameResultsRevision)&&gameShardFastCache.size===size;
   const previousGame=gameShardFastCache;
   const appended=key==='gameResults'&&previousGame?.array===array&&previousGame.size===size&&Number.isSafeInteger(window.beGameResultsRevision)&&window.beGameResultsRevision>previousGame.version&&array.length>previousGame.length&&array.length-previousGame.length===window.beGameResultsRevision-previousGame.version;
   const cachedGame=(gameFast||(appended&&(i+1)*size<=previousGame.length))&&previousGame.parts[i]!==undefined;
   if(cachedGame)fastReused++;
   const raw=cachedGame?previousGame.parts[i]:JSON.stringify(array.slice(i*size,(i+1)*size));
   serializeMs+=performance.now()-serializeStart;
   const cacheKey=`${key}:${i}`;
   rawBytes+=raw.length;
   if(shardGzipCache.get(cacheKey)?.raw===raw)cacheHits++;else changed++;
   const gzipStart=performance.now();
   const encoded=await encodeCloudShard(raw,cacheKey);
   gzipMs+=performance.now()-gzipStart;
   return [`beShard_${key}_${i}`,encoded];
  });
  if(key==='gameResults'&&Number.isSafeInteger(window.beGameResultsRevision)){
   gameShardFastCache={array,version:window.beGameResultsRevision,length:array.length,size,parts:entries.map((_,i)=>shardGzipCache.get('gameResults:'+i)?.raw)};
  }else if(key==='gameResults')gameShardFastCache=null;
  return {key,size,length:array.length,count,entries,diagnostic:{key,chunks:count,cacheHits,changed,fastReused,gameCacheReason,rawBytes,serializeMs:+serializeMs.toFixed(1),gzipWaitSumMs:+gzipMs.toFixed(1),ms:+(performance.now()-started).toFixed(1)}};
 });
 window.beCloudArrayShardTiming=packed.map(x=>x.diagnostic);
 window.beCloudShardSummary=packed.map(x=>({field:x.key,chunks:x.diagnostic.chunks,changed:x.diagnostic.changed,cacheHits:x.diagnostic.cacheHits,serializeMs:x.diagnostic.serializeMs,wallMs:x.diagnostic.ms,gzipTaskSumMs:x.diagnostic.gzipWaitSumMs,rawKB:Math.round(x.diagnostic.rawBytes/1024)}));
 for(const {key,size,length,count,entries,kind} of packed){
  manifest.fields[key]={count,length,size,...(kind?{kind}:{})};
  for(const [name,encoded] of entries)copy[name]=encoded;
  delete copy[key];
 }
 if(yearArchive){
  const seasons={},size=shardArrayFields.clubTransactionArchive;
  for(const [year,items] of Object.entries(archive)){
   const count=Math.ceil(items.length/size);seasons[year]={count,length:items.length,size};
   const pieces=await Promise.all(Array.from({length:count},async(_,i)=>{
    const name='beShard_clubTransactionArchive_'+year+'_'+i;
    return [name,await encodeCloudShard(JSON.stringify(items.slice(i*size,(i+1)*size)),name)];
   }));
   for(const [name,value] of pieces)copy[name]=value;
  }
  manifest.fields.clubTransactionArchive={kind:'yearArrays',seasons};delete copy.clubTransactionArchive;
 }
 if(hasReportMap){
  // Monthly reports mutate daily, while previous months are retained verbatim.
  // Keep the exact insertion order in tuple indices, including unusual old keys.
  const buckets=new Map(),entries=Object.entries(reportMap);
  entries.forEach(([key,value],index)=>{
   const match=key.match(/^(\d{4})-(\d{1,2})-/),month=Number(value?.month||match?.[2]),year=Number(value?.year||match?.[1]);
   const group=Number.isSafeInteger(year)&&year>=1900&&month>=1&&month<=12?year+'-'+month:'legacy-'+amateurBucket(key);
   if(!buckets.has(group))buckets.set(group,[]);buckets.get(group).push([index,key,value]);
  });
  const groups=[...buckets.keys()];
  await Promise.all(groups.map(async group=>{const name='beShard_trainingReports_month_'+group;copy[name]=await encodeCloudShard(JSON.stringify(buckets.get(group)),name)}));
  manifest.fields.trainingReports={kind:'monthlyReports',length:entries.length,groups};delete copy.trainingReports;
 }
 copy.beShardManifest=manifest;
 return copy;
}
async function unpackCloudShards(state){
 const manifest=state?.beShardManifest;
 if(!manifest)return state;
 if(manifest.version!==1||!manifest.fields||typeof manifest.fields!=='object')throw Error('클라우드 분할 저장 형식이 올바르지 않습니다');
 if(typeof DecompressionStream!=='function')throw Error('클라우드 분할 저장을 해제할 수 없는 브라우저입니다');
 for(const [key,meta] of Object.entries(manifest.fields)){
  if(key==='trainingReports'&&meta?.kind==='monthlyReports'){
   if(!Number.isSafeInteger(meta.length)||meta.length<0||!Array.isArray(meta.groups)||meta.groups.length>100000||new Set(meta.groups).size!==meta.groups.length)throw Error('훈련 보고서 분할 메타데이터 오류');
   const entries=await Promise.all(meta.groups.map(async group=>{
    if(typeof group!=='string'||!/^([0-9]{4}-([1-9]|1[0-2])|legacy-[0-9]+)$/.test(group))throw Error('훈련 보고서 묶음 형식 오류');
    const name='beShard_trainingReports_month_'+group,encoded=state[name];if(typeof encoded!=='string')throw Error('훈련 보고서 일부 누락: '+name);
    const raw=await decodeCloudGzipText(encoded),rows=JSON.parse(raw);
    if(!Array.isArray(rows))throw Error('훈련 보고서 묶음 오류');
    shardGzipCache.set(name,{raw,encoded});return {name,rows};
   }));
   const ordered=new Array(meta.length),keys=new Set();
   for(const {rows} of entries)for(const tuple of rows){if(!Array.isArray(tuple)||tuple.length!==3||!Number.isSafeInteger(tuple[0])||tuple[0]<0||tuple[0]>=meta.length||ordered[tuple[0]]||typeof tuple[1]!=='string'||keys.has(tuple[1]))throw Error('훈련 보고서 순서·중복 오류');ordered[tuple[0]]=tuple;keys.add(tuple[1])}
   if(keys.size!==meta.length)throw Error('훈련 보고서 복원 길이 오류');
   const reports={};for(const [,name,value] of ordered)Object.defineProperty(reports,name,{value,writable:true,configurable:true,enumerable:true});
   for(const {name} of entries)delete state[name];state.trainingReports=reports;continue;
  }
  if(key==='clubTransactionArchive'&&meta?.kind==='yearArrays'){
   if(!meta.seasons||typeof meta.seasons!=='object'||Array.isArray(meta.seasons))throw Error('구단 변동 기록 메타데이터 오류');
   const archive={};
   for(const [year,part] of Object.entries(meta.seasons)){
    if(!/^\d{4}$/.test(year)||!Number.isSafeInteger(part.count)||part.count<0||part.count>100000||!Number.isSafeInteger(part.length)||part.length<0||!Number.isSafeInteger(part.size)||part.size<1||part.size>10000||part.length>part.count*part.size)throw Error('구단 변동 기록 길이 오류');
    const pieces=await Promise.all(Array.from({length:part.count},async(_,i)=>{
     const name='beShard_clubTransactionArchive_'+year+'_'+i,encoded=state[name];
     if(typeof encoded!=='string')throw Error('구단 변동 기록 일부 누락: '+name);
     const raw=await decodeCloudGzipText(encoded);
     const value=JSON.parse(raw);if(!Array.isArray(value))throw Error('구단 변동 기록 배열 오류');
     shardGzipCache.set(name,{raw,encoded});delete state[name];return value;
    }));
    archive[year]=pieces.flat();if(archive[year].length!==part.length)throw Error('구단 변동 기록 복원 길이 오류');
   }
   state[key]=archive;continue;
  }
  if(!Object.prototype.hasOwnProperty.call(shardArrayFields,key)||!Number.isSafeInteger(meta.count)||meta.count<0||meta.count>100000||!Number.isSafeInteger(meta.length)||meta.length<0)throw Error('클라우드 분할 저장 메타데이터가 올바르지 않습니다');
  if(key==='players'&&meta.kind==='splitRows'){
   const groups={};
   for(const group of ['base','live'])groups[group]=(await Promise.all(Array.from({length:meta.count},async(_,i)=>{
    const name='beShard_players_'+group+'_'+i,encoded=state[name];if(typeof encoded!=='string')throw Error('선수 분할 기록 일부 누락: '+name);
    const raw=await decodeCloudGzipText(encoded);
    const value=JSON.parse(raw);if(!Array.isArray(value))throw Error('선수 분할 기록 배열 오류');
    shardGzipCache.set(name,{raw,encoded});delete state[name];return value;
   }))).flat();
   if(groups.base.length!==meta.length||groups.live.length!==meta.length)throw Error('선수 분할 기록 길이 오류');
   state[key]=groups.base.map((base,i)=>joinCloudPlayer(base,groups.live[i]));continue;
  }
  const pieces=await Promise.all(Array.from({length:meta.count},async(_,i)=>{
   const name=`beShard_${key}_${i}`,encoded=state[name];
   if(typeof encoded!=='string')throw Error('클라우드 저장 데이터 일부가 누락되었습니다: '+name);
   const raw=await decodeCloudGzipText(encoded);
   const decoded=JSON.parse(raw);
   if(!Array.isArray(decoded))throw Error('클라우드 저장 배열 형식 오류: '+name);
   shardGzipCache.set(key+':'+i,{raw,encoded});
   delete state[name];return decoded;
  }));
  state[key]=pieces.flat();
  if(state[key].length!==meta.length)throw Error('클라우드 저장 배열 길이가 일치하지 않습니다: '+key);
 }
 delete state.beShardManifest;
 return state;
}
// Versioned league archive shards; legacy whole-field gzip remains supported.
const leagueShardFields=['highSchoolBaseball','collegeBaseball','minorLeague','independentBaseball'];
// League records change across most players each day, so larger chunks avoid excessive PATCH keys.
// Existing manifests retain their recorded chunk counts and remain readable.
const leagueShardSize=24;
function leagueShardName(field,season,name,i){return 'beLeaguePart_'+field+'_'+encodeURIComponent(season)+'_'+encodeURIComponent(name)+'_'+i}
function leagueRowName(field,season,name,group,i){return 'beLeagueRows_'+field+'_'+encodeURIComponent(season)+'_'+encodeURIComponent(name)+'_'+group+'_'+i}
function leagueDayName(field,season,name,day,i){return 'beLeagueDay_'+field+'_'+encodeURIComponent(season)+'_'+encodeURIComponent(name)+'_'+day+'_'+i}
const leagueSeasonPreparationCache=new Map();
let leagueSeasonPreparationBytes=0;
const leagueSeasonPreparationSkipped=new Set();
function rememberLeagueSeason(key,entry){
 for(const descriptor of entry.descriptors){if(descriptor.days){for(const day of descriptor.days)Object.freeze(day);Object.freeze(descriptor.days)}Object.freeze(descriptor)}Object.freeze(entry.descriptors);
 const previous=leagueSeasonPreparationCache.get(key);if(previous)leagueSeasonPreparationBytes-=previous.raw.length;
 leagueSeasonPreparationCache.delete(key);
 if(entry.raw.length<=4000000&&leagueSeasonPreparationBytes+entry.raw.length<=24000000){leagueSeasonPreparationCache.set(key,entry);leagueSeasonPreparationBytes+=entry.raw.length}
 else leagueSeasonPreparationSkipped.add(key);

}
async function packLeagueShards(state){
 if(typeof CompressionStream!=='function')return state;
 const targets=leagueShardFields.filter(field=>state?.[field]&&typeof state[field]==='object'&&!Array.isArray(state[field]));
 if(!targets.length)return state;
 const copy={...state},manifest={version:1,fields:{}};
 const packed=await mapCloudWork(targets,1,async field=>{
  const seasons={},parts=[];
  for(const [season,node] of Object.entries(state[field])){
   if(!node||typeof node!=='object'||Array.isArray(node))return null;
   // Active seasons change daily: comparing a whole-season JSON string first
   // would serialize their players and games twice. Inspect each shard exactly.
   const cacheKey=field+':'+season,isCurrent=String(season)===String(state.year),cached=isCurrent?null:leagueSeasonPreparationCache.get(cacheKey),cacheEligible=!isCurrent&&(!!cached||(!leagueSeasonPreparationSkipped.has(cacheKey)&&leagueSeasonPreparationBytes<24000000)),rawNode=cacheEligible?JSON.stringify(node):null;
   if(cached&&cached.raw===rawNode){seasons[season]=cached.descriptors;parts.push(...cached.parts);continue}
   const partStart=parts.length,descriptors=[];
   for(const [name,value] of Object.entries(node)){
    const isArray=Array.isArray(value),count=isArray?Math.ceil(value.length/leagueShardSize):1;
    let dayLog=isArray&&name==='gameLog';
    const dayRanges=[];
    if(dayLog){
     let priorDay=-1;
     for(let i=0;i<value.length;i++){
      const row=value[i],day=row?.day;
      if(!row||typeof row!=='object'||Array.isArray(row)||!Number.isSafeInteger(day)||day<0||day<priorDay){dayLog=false;break;}
      if(day!==priorDay)dayRanges.push({day,start:i,end:i+1});
      else dayRanges[dayRanges.length-1].end=i+1;
      priorDay=day;
     }
    }
    if(dayLog){
     const days=[];for(const {day,start,end} of dayRanges){const length=end-start,chunks=Math.ceil(length/leagueShardSize);days.push({day,count:chunks,length});for(let i=0;i<chunks;i++)parts.push({name:leagueDayName(field,season,name,day,i),raw:JSON.stringify(value.slice(start+i*leagueShardSize,Math.min(end,start+(i+1)*leagueShardSize)))});}
     descriptors.push({name,kind:'dayLog',length:value.length,count:days.reduce((n,d)=>n+d.count,0),days});continue;
    }
    const splitRows=isArray&&['players','prospects'].includes(name);
    descriptors.push({name,kind:splitRows?'splitRows':isArray?'array':'value',length:isArray?value.length:null,count});
    if(splitRows){for(let i=0;i<count;i++){const rows=value.slice(i*leagueShardSize,(i+1)*leagueShardSize).map(splitCloudPlayer);for(const group of ['base','live'])parts.push({name:leagueRowName(field,season,name,group,i),raw:JSON.stringify(rows.map(row=>row[group]))});}}
    else for(let i=0;i<count;i++)parts.push({name:leagueShardName(field,season,name,i),raw:JSON.stringify(isArray?value.slice(i*leagueShardSize,(i+1)*leagueShardSize):value)});
   }
   seasons[season]=descriptors;
   if(cacheEligible)rememberLeagueSeason(cacheKey,{raw:rawNode,descriptors,parts:parts.slice(partStart)});
  }
  const started=performance.now();
  let cacheHits=0,changed=0,rawBytes=0,encodedBytes=0;
  const changedFields=Object.create(null);
  const changedPlayerChunks=Object.create(null);
  const changedPlayerProperties=Object.create(null);
  const encoded=await mapCloudWork(parts,shardGzipConcurrency,async p=>{
   rawBytes+=p.raw.length;
   if(shardGzipCache.get(p.name)?.raw===p.raw)cacheHits++;else{changed++;const fieldName=p.name.split('_').slice(2,-1).join('_');changedFields[fieldName]=(changedFields[fieldName]||0)+1;if(window.beCloudDeepPlayerDiagnostics===true&&(fieldName.includes('players')||fieldName.includes('prospects'))){const prior=shardGzipCache.get(p.name)?.raw;try{const before=prior?JSON.parse(prior):null;const after=JSON.parse(p.raw);if(Array.isArray(before)&&Array.isArray(after)){let altered=0;for(let i=0;i<after.length;i++)if(JSON.stringify(before[i])!==JSON.stringify(after[i])){altered++;if(before[i]&&after[i]&&typeof before[i]==='object'&&typeof after[i]==='object'){for(const k of new Set([...Object.keys(before[i]),...Object.keys(after[i])])){if(JSON.stringify(before[i][k])!==JSON.stringify(after[i][k])){const label=fieldName+'/'+k;changedPlayerProperties[label]=(changedPlayerProperties[label]||0)+1;}}}}changedPlayerChunks[fieldName]=(changedPlayerChunks[fieldName]||0)+altered;}}catch(_){}}}
   const value=await encodeCloudShard(p.raw,p.name);
   encodedBytes+=value.length;
   return [p.name,value];
  });
  return {field,seasons,encoded,diagnostic:{field,parts:parts.length,cacheHits,changed,rawBytes,encodedBytes,changedFields,changedPlayerChunks,changedPlayerProperties,gzipMs:+(performance.now()-started).toFixed(1)}};
 });
 if(packed.some(x=>!x))return state;
 window.beCloudLeagueShardTiming=packed.map(x=>x.diagnostic);
 for(const {field,seasons,encoded} of packed){
  manifest.fields[field]={seasons};
  for(const [name,value] of encoded)copy[name]=value;
  delete copy[field];
 }
 copy.beLeagueShardManifest=manifest;
 return copy;
}
async function unpackLeagueShards(state){
 const manifest=state?.beLeagueShardManifest;
 if(!manifest)return state;
 if(manifest.version!==1||!manifest.fields||typeof manifest.fields!=='object')throw Error('리그 저장 메타데이터 오류');
 if(typeof DecompressionStream!=='function')throw Error('리그 기록 압축 해제 불가');
 for(const [field,meta] of Object.entries(manifest.fields)){
  if(!/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(field)||field==='__proto__'||field==='constructor'||field==='prototype'||!meta?.seasons||typeof meta.seasons!=='object')throw Error('리그 저장 필드 오류: '+field);
  const root={};
  for(const [season,descriptors] of Object.entries(meta.seasons)){
   if(!Array.isArray(descriptors))throw Error('리그 시즌 메타데이터 오류');
   const entries=await Promise.all(descriptors.map(async d=>{
    if(typeof d.name!=='string'||!Number.isSafeInteger(d.count)||d.count<0||d.count>100000||!['array','value','splitRows','dayLog'].includes(d.kind)||d.kind!=='value'&&(!Number.isSafeInteger(d.length)||d.length<0)||d.kind==='value'&&d.count!==1)throw Error('리그 묶음 메타데이터 오류');
    if(d.kind==='dayLog'){
     if(!Array.isArray(d.days)||d.days.some((part,i)=>!Number.isSafeInteger(part.day)||part.day<0||(i>0&&part.day<=d.days[i-1].day)||!Number.isSafeInteger(part.count)||part.count<1||part.count>100000||!Number.isSafeInteger(part.length)||part.length<1)||d.days.reduce((n,x)=>n+x.count,0)!==d.count)throw Error('경기 로그 날짜 메타데이터 오류');
     const keys=[],rows=[];
     for(const part of d.days){
      const chunks=await Promise.all(Array.from({length:part.count},async(_,i)=>{
       const key=leagueDayName(field,season,d.name,part.day,i),encoded=state[key];if(typeof encoded!=='string')throw Error('경기 로그 일부 누락: '+key);
       const raw=await decodeCloudGzipText(encoded);
       const value=JSON.parse(raw);if(!Array.isArray(value)||value.some(row=>!row||row.day!==part.day))throw Error('경기 로그 날짜 오류');shardGzipCache.set(key,{raw,encoded});keys.push(key);return value;
      }));
      const values=chunks.flat();if(values.length!==part.length)throw Error('경기 로그 날짜별 길이 불일치');rows.push(...values);
     }
     if(rows.length!==d.length)throw Error('경기 로그 전체 길이 불일치');return {name:d.name,value:rows,keys};
    }
    if(d.kind==='splitRows'){
     const groups={},keys=[];
     for(const group of ['base','live'])groups[group]=(await Promise.all(Array.from({length:d.count},async(_,i)=>{
      const key=leagueRowName(field,season,d.name,group,i),encoded=state[key];if(typeof encoded!=='string')throw Error('리그 선수 기록 누락: '+key);
      const raw=await decodeCloudGzipText(encoded);
      const value=JSON.parse(raw);if(!Array.isArray(value))throw Error('리그 선수 기록 배열 오류');shardGzipCache.set(key,{raw,encoded});keys.push(key);return value;
     }))).flat();
     if(groups.base.length!==d.length||groups.live.length!==d.length)throw Error('리그 선수 기록 길이 불일치');
     return {name:d.name,value:groups.base.map((base,i)=>joinCloudPlayer(base,groups.live[i])),keys};
    }
    const pieces=await Promise.all(Array.from({length:d.count},async(_,i)=>{
     const key=leagueShardName(field,season,d.name,i),encoded=state[key];
     if(typeof encoded!=='string')throw Error('리그 기록 누락: '+key);
     const raw=await decodeCloudGzipText(encoded);
     const value=JSON.parse(raw);shardGzipCache.set(key,{raw,encoded});return {key,value};
    }));
    const value=d.kind==='array'?pieces.flatMap(p=>{
     if(!Array.isArray(p.value))throw Error('리그 배열 형식 오류');
     return p.value;
    }):pieces[0].value;
    if(d.kind==='array'&&value.length!==d.length)throw Error('리그 기록 길이 불일치');
    return {name:d.name,value,keys:pieces.map(p=>p.key)};
   }));
   const node={};
   for(const e of entries){if(Object.prototype.hasOwnProperty.call(node,e.name))throw Error('리그 중복 필드');node[e.name]=e.value;for(const key of e.keys)delete state[key]}
   root[season]=node;
  }
  state[field]=root;
 }
 delete state.beLeagueShardManifest;
 return state;
}
// Stable, independently compressed amateur-career buckets. Old saves remain readable.
const amateurBucketCount=32;
function amateurBucket(key){let h=2166136261;for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0)%amateurBucketCount}
// Career rows from completed seasons stay separate from this season's counters.
async function packYearAmateurBuckets(state,data){
 const bins=new Map(),empty=[];
 for(const key of Object.keys(data).sort()){
  const rows=data[key];if(!rows.length){empty.push(key);continue;}
  for(let index=0;index<rows.length;index++){
   const row=rows[index],year=String(row.year);
   if(!bins.has(year))bins.set(year,new Map());
   const buckets=bins.get(year),bucket=amateurBucket(key);
   if(!buckets.has(bucket))buckets.set(bucket,Object.create(null));
   const entries=buckets.get(bucket);(entries[key]||(entries[key]=[])).push([index,row]);
  }
 }
 const copy={...state},parts={};
 for(const year of [...bins.keys()].sort()){
  const buckets=bins.get(year),indices=[...buckets.keys()].sort((a,b)=>a-b);parts[year]=indices;
  const encoded=await mapCloudWork(indices,shardGzipConcurrency,async index=>{
   const name='beAmateurYear_'+year+'_'+index;return [name,await encodeCloudShard(JSON.stringify(buckets.get(index)),name)];
  });for(const [name,value] of encoded)copy[name]=value;
 }
 copy.beAmateurBucketManifest={version:2,count:amateurBucketCount,entries:Object.keys(data).length,parts,empty};
 delete copy.amateurCareerArchive;return copy;
}
async function unpackYearAmateurBuckets(state,meta){
 if(meta.count!==amateurBucketCount||!Number.isSafeInteger(meta.entries)||meta.entries<0||!meta.parts||typeof meta.parts!=='object'||Array.isArray(meta.parts)||!Array.isArray(meta.empty))throw Error('연도별 아마추어 경력 메타데이터 오류');
 if(typeof DecompressionStream!=='function')throw Error('아마추어 경력 압축 해제 불가');
 const records=new Map();
 for(const key of meta.empty){if(typeof key!=='string'||records.has(key))throw Error('아마추어 빈 경력 중복 오류');records.set(key,new Map());}
 for(const [year,indices] of Object.entries(meta.parts)){
  if(!/^\d{4}$/.test(year)||!Array.isArray(indices)||new Set(indices).size!==indices.length||indices.some(i=>!Number.isInteger(i)||i<0||i>=amateurBucketCount))throw Error('아마추어 연도별 조각 오류');
  const chunks=await Promise.all(indices.map(async index=>{
   const name='beAmateurYear_'+year+'_'+index,encoded=state[name];if(typeof encoded!=='string')throw Error('아마추어 연도별 경력 누락: '+name);
   const raw=await decodeCloudGzipText(encoded);
   const value=JSON.parse(raw);if(!value||typeof value!=='object'||Array.isArray(value))throw Error('아마추어 경력 객체 오류');
   shardGzipCache.set(name,{raw,encoded});delete state[name];return value;
  }));
  for(const chunk of chunks)for(const [key,rows] of Object.entries(chunk)){
   if(!Array.isArray(rows)||meta.empty.includes(key))throw Error('아마추어 경력 배열 오류');
   if(!records.has(key))records.set(key,new Map());const record=records.get(key);
   for(const pair of rows){
    if(!Array.isArray(pair)||pair.length!==2||!Number.isSafeInteger(pair[0])||pair[0]<0||record.has(pair[0])||Number(pair[1]?.year)!==Number(year))throw Error('아마추어 경력 순서 오류');
    record.set(pair[0],pair[1]);
   }
  }
 }
 if(records.size!==meta.entries)throw Error('아마추어 경력 개수 불일치');
 const restored=[];for(const [key,record] of records){const rows=[...record].sort((a,b)=>a[0]-b[0]);if(rows.some(([index],i)=>index!==i))throw Error('아마추어 경력 순서 누락');restored.push([key,rows.map(([,row])=>row)]);}
 state.amateurCareerArchive=Object.fromEntries(restored);delete state.beAmateurBucketManifest;return state;
}
async function packAmateurBuckets(state){
 const data=state?.amateurCareerArchive;
 if(!data||typeof data!=='object'||Array.isArray(data)||typeof CompressionStream!=='function')return state;
 if(Object.values(data).every(rows=>Array.isArray(rows)&&rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&Number.isInteger(row.year)&&row.year>=1900&&row.year<=9999)))return packYearAmateurBuckets(state,data);
 const buckets=Array.from({length:amateurBucketCount},()=>({}));
 for(const [key,value] of Object.entries(data))buckets[amateurBucket(key)][key]=value;
 const encoded=await Promise.all(buckets.map((bucket,i)=>encodeCloudShard(JSON.stringify(bucket),'amateur:'+i)));
 const copy={...state};
 encoded.forEach((value,i)=>{copy['beAmateurBucket_'+i]=value});
 copy.beAmateurBucketManifest={version:1,count:amateurBucketCount,entries:Object.keys(data).length};
 delete copy.amateurCareerArchive;
 return copy;
}
async function unpackAmateurBuckets(state){
 const meta=state?.beAmateurBucketManifest;
 if(!meta)return state;
 if(meta.version===2)return unpackYearAmateurBuckets(state,meta);
 if(meta.version!==1||meta.count!==amateurBucketCount||!Number.isSafeInteger(meta.entries)||meta.entries<0)throw Error('아마추어 경력 메타데이터 오류');
 if(typeof DecompressionStream!=='function')throw Error('아마추어 경력 압축 해제 불가');
 const chunks=await Promise.all(Array.from({length:meta.count},async(_,i)=>{
  const name='beAmateurBucket_'+i,encoded=state[name];
  if(typeof encoded!=='string')throw Error('아마추어 경력 묶음 누락: '+name);
  const raw=await decodeCloudGzipText(encoded);
  const obj=JSON.parse(raw);
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('아마추어 경력 묶음 오류');
  shardGzipCache.set('amateur:'+i,{raw,encoded});return obj;
 }));
 const restored={};
 for(const chunk of chunks)for(const [key,value] of Object.entries(chunk)){
  if(Object.prototype.hasOwnProperty.call(restored,key))throw Error('아마추어 경력 중복 기록');
  restored[key]=value;
 }
 if(Object.keys(restored).length!==meta.entries)throw Error('아마추어 경력 기록 개수 불일치');
 chunks.forEach((_,i)=>delete state['beAmateurBucket_'+i]);
 delete state.beAmateurBucketManifest;
 state.amateurCareerArchive=restored;
 return state;
}
// Lossless packing for large auxiliary league datasets. Only the wire snapshot changes.
const auxiliarySaveFields=['gameResults','highSchoolBaseball','collegeBaseball','nationalTeamResults','minorLeague','amateurCareerArchive','players','trainingReports','clubTransactionArchive','draftResults','faMarket','leagueOffice'];
// Reuse compressed bytes when an auxiliary dataset has not changed identity.
const auxiliaryCompressionCache=new WeakMap();
// Cross-object cache: safe even when a render/simulation rebuilds an archive object.
// Reuse only after exact serialized JSON equality; never trust reference identity alone.
const auxiliaryLastCompressed=new Map();
const auxiliaryArchiveProbe=new Map();
function beProbeAuxiliaryArchive(key,raw){
 const prior=auxiliaryArchiveProbe.get(key);
 const now={bytes:raw.length,changed:prior!==undefined&&prior!==raw,initial:prior===undefined};
 auxiliaryArchiveProbe.set(key,raw);
 return now;
}

// Lossless, backward-compatible history sharding. Completed seasons are
// independent top-level PATCH fields; legacy unsharded saves still load.
async function packHistoryShards(state){
 const history=state?.history;
 if(!history||typeof history!=='object'||Array.isArray(history)||typeof CompressionStream!=='function')return state;
 const copy={...state},parts=[],keys=Object.keys(history),jobs=[];
 for(const key of keys){
  if(key==='seasons'&&history.seasons&&typeof history.seasons==='object'&&!Array.isArray(history.seasons)){
   const years=Object.keys(history.seasons);
   for(const year of years)jobs.push({name:'beHistorySeason_'+encodeURIComponent(year),value:history.seasons[year]});
   parts.push({key,kind:'seasons',years});
  }else{
   const name='beHistoryField_'+encodeURIComponent(key);
   jobs.push({name,value:history[key]});
   parts.push({key,kind:'field',name});
  }
 }
 await Promise.all(jobs.map(async job=>{copy[job.name]=await encodeCloudShard(JSON.stringify(job.value),job.name)}));
 copy.beHistoryShardManifest={version:1,parts};
 delete copy.history;
 return copy;
}
async function unpackHistoryShards(state){
 const meta=state?.beHistoryShardManifest;
 if(!meta)return state;
 if(meta.version!==1||!Array.isArray(meta.parts)||typeof DecompressionStream!=='function')throw Error('역사 기록 분할 저장 형식 오류');
 const history={};
 const decode=async name=>{
  const encoded=state[name];
  if(typeof encoded!=='string')throw Error('역사 기록 조각 누락: '+name);
  const raw=await decodeCloudGzipText(encoded);
  shardGzipCache.set(name,{raw,encoded});
  delete state[name];
  return JSON.parse(raw);
 };
 for(const part of meta.parts){
  if(part.kind==='seasons'&&Array.isArray(part.years)){
   const seasons={};
   for(const year of part.years)seasons[year]=await decode('beHistorySeason_'+encodeURIComponent(year));
   history[part.key]=seasons;
  }else if(part.kind==='field'&&typeof part.name==='string')history[part.key]=await decode(part.name);
  else throw Error('역사 기록 메타데이터 오류');
 }
 state.history=history;
 delete state.beHistoryShardManifest;
 return state;
}
async function packAuxiliaryFields(state){
 if(typeof CompressionStream!=='function'||typeof TextEncoder==='undefined')return state;
 // Independent league archives can be compressed concurrently, while preserving
 // byte-for-byte JSON content and the existing cache / unpack format.
 const fieldTimings=[];
 // Expensive subtree diagnostics are opt-in; normal saves must not stringify archives twice.
 if(window.beCloudArchiveDiagnosticsRequested===true){
  window.beCloudArchiveDiagnosticsRequested=false;
 // Diagnostic only: discover stable internal subtrees before changing the save format.
 const archiveSubtreeShapes={};
 for(const key of ['highSchoolBaseball','collegeBaseball','minorLeague']){
  const root=state?.[key];
  if(!root||typeof root!=='object'||Array.isArray(root))continue;
  const top=Object.keys(root);
  archiveSubtreeShapes[key]=top.map(name=>{
   const node=root[name];
   const children=node&&typeof node==='object'&&!Array.isArray(node)?Object.keys(node):[];
   return {rootKey:name,kind:Array.isArray(node)?'array':typeof node,
    length:Array.isArray(node)?node.length:null,childCount:children.length,
    children:children.slice(0,20).map(k=>({key:k,kind:Array.isArray(node[k])?'array':typeof node[k],
     length:Array.isArray(node[k])?node[k].length:null}))};
  });
 }
 window.beCloudArchiveSubtreeShapes=archiveSubtreeShapes;
 window.beCloudArchiveSubtreeBytes=Object.fromEntries(
  ['highSchoolBaseball','collegeBaseball','minorLeague'].map(key=>{
   const root=state?.[key];
   const seasons=root&&typeof root==='object'&&!Array.isArray(root)?
    Object.entries(root).map(([season,node])=>({
     season,
     children:node&&typeof node==='object'&&!Array.isArray(node)?
      Object.entries(node).map(([field,value])=>({
       field,bytes:JSON.stringify(value)?.length??0,
       kind:Array.isArray(value)?'array':typeof value,
       count:Array.isArray(value)?value.length:null
      })).sort((a,b)=>b.bytes-a.bytes):[]
    })):[];
   return [key,seasons];
  })
 );

 }

 const entries=await Promise.all(auxiliarySaveFields.map(async key=>{
  if(state?.[key]===undefined)return null;
  const fieldStart=performance.now();
  const value=state[key];
  const raw=JSON.stringify(value);
  const serializedAt=performance.now();
  const archiveProbe=beProbeAuxiliaryArchive(key,raw);
  const cached=(value&&typeof value==='object'?auxiliaryCompressionCache.get(value):null)||auxiliaryLastCompressed.get(key);
  if(cached&&cached.key===key&&cached.raw===raw){fieldTimings.push({key,serializeMs:+(serializedAt-fieldStart).toFixed(1),gzipMs:0,cacheHit:true,rawBytes:raw.length,changedSinceLastSave:archiveProbe.changed,initial:archiveProbe.initial});return cached.encoded?{key,encoded:cached.encoded}:null;}
  if(!raw||raw.length<20000){fieldTimings.push({key,serializeMs:+(serializedAt-fieldStart).toFixed(1),gzipMs:0,cacheHit:false,rawBytes:raw?.length||0});return null;}
  try{
   const zipped=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
   let binary='';for(let i=0;i<zipped.length;i+=8192)binary+=String.fromCharCode(...zipped.subarray(i,i+8192));
   const encoded=btoa(binary);
   const useful=encoded.length<raw.length*.8;
   fieldTimings.push({key,serializeMs:+(serializedAt-fieldStart).toFixed(1),gzipMs:+(performance.now()-serializedAt).toFixed(1),cacheHit:false,rawBytes:raw.length,packedBytes:encoded.length,changedSinceLastSave:archiveProbe.changed,initial:archiveProbe.initial});
   const cacheEntry={key,raw,encoded:useful?encoded:null};
   if(value&&typeof value==='object')auxiliaryCompressionCache.set(value,cacheEntry);
   auxiliaryLastCompressed.set(key,cacheEntry);
   return useful?{key,encoded}:null;
  }catch(_){fieldTimings.push({key,serializeMs:+(serializedAt-fieldStart).toFixed(1),gzipMs:+(performance.now()-serializedAt).toFixed(1),failed:true});return null}
 }));
 window.beCloudFieldPackingTiming=fieldTimings.sort((a,b)=>(b.serializeMs+b.gzipMs)-(a.serializeMs+a.gzipMs));
 window.beCloudArchiveShapes=Object.fromEntries(auxiliarySaveFields.filter(key=>state?.[key]!==undefined).map(key=>{
  const value=state[key];
  const kind=Array.isArray(value)?'array':value===null?'null':typeof value;
  const keys=value&&typeof value==='object'&&!Array.isArray(value)?Object.keys(value):[];
  return [key,{kind,length:Array.isArray(value)?value.length:undefined,keyCount:keys.length,
   topKeys:keys.slice(0,15).map(k=>({key:k,kind:Array.isArray(value[k])?'array':typeof value[k],
    size:Array.isArray(value[k])?value[k].length:undefined}))}];
 }));
 window.beCloudAuxiliaryDiagnostics={fields:fieldTimings.map(x=>({...x})),totalRawBytes:fieldTimings.reduce((n,x)=>n+(x.rawBytes||0),0),cacheHits:fieldTimings.filter(x=>x.cacheHit).length,compressedFields:fieldTimings.filter(x=>x.packedBytes).length};
 const active=entries.filter(Boolean);
 if(!active.length)return state;
 const copy={...state};
 // Each auxiliary archive is an independent PATCH field, avoiding a full
 // bePackedAuxiliaryGzip retransmission when only one archive changes.
 for(const {key,encoded} of active){
  copy['bePackedAux_'+key]=encoded;
  delete copy[key];
 }
 return copy;
}
async function unpackAuxiliaryFields(state){
 const packed=state?.bePackedAuxiliaryGzip;
 const hasLegacy=packed&&typeof packed==='object';
 if(!hasLegacy&&!auxiliarySaveFields.some(key=>typeof state?.['bePackedAux_'+key]==='string'))return state;
 if(typeof DecompressionStream!=='function')throw Error('저장 데이터 압축 해제를 지원하는 브라우저가 필요합니다');
 for(const key of auxiliarySaveFields){
  const individual=state['bePackedAux_'+key];
  const encoded=typeof individual==='string'?individual:hasLegacy?packed[key]:null;
  if(typeof encoded!=='string')continue;
  const raw=await decodeCloudGzipText(encoded);state[key]=JSON.parse(raw);
  const cacheEntry={key,raw,encoded};auxiliaryLastCompressed.set(key,cacheEntry);if(state[key]&&typeof state[key]==='object')auxiliaryCompressionCache.set(state[key],cacheEntry);
  delete state['bePackedAux_'+key];
 }
 delete state.bePackedAuxiliaryGzip;
 return state;
}
// Track actual wire-payload growth without serializing the state a second time.
const cloudPayloadHistory=[];
function recordCloudPayload(bytes){
 const previous=cloudPayloadHistory.length?cloudPayloadHistory[cloudPayloadHistory.length-1]:null;
 cloudPayloadHistory.push(bytes);
 if(cloudPayloadHistory.length>11)cloudPayloadHistory.shift();
 const first=cloudPayloadHistory[0];
 window.beCloudPayloadGrowth={
  bytes,deltaBytes:previous===null?null:bytes-previous,
  windowSaves:cloudPayloadHistory.length,
  windowDeltaBytes:cloudPayloadHistory.length>1?bytes-first:0,
  averageDeltaBytes:cloudPayloadHistory.length>1?Math.round((bytes-first)/(cloudPayloadHistory.length-1)):0
 };
}
async function call(path,method='GET',data,rev,preSerializedJson){
 const headers={Accept:'application/json'};if(token)headers.Authorization='Bearer '+token;
 if(data!==undefined)headers['Content-Type']='application/json';
 if(rev!==undefined)headers['If-Match']=String(rev);
 const measure=path==='/v2/saves/main'&&(method==='PUT'||method==='PATCH');
 const start=measure?performance.now():0;
 const json=data===undefined?undefined:(preSerializedJson===undefined?JSON.stringify(data):preSerializedJson);
 const serializedAt=measure?performance.now():0;
 let body=json;
 // Large saves are transferred compressed only when the browser supports it.
 // Retry uncompressed on unsupported-content-encoding responses; never retry conflicts.
 let compressed=false;
 if(path==='/v2/saves/main'&&(method==='PUT'||method==='PATCH')&&json&&json.length>100000&&gzipSaveSupported&&typeof CompressionStream==='function'){
  try{
   const stream=new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
   body=await new Response(stream).arrayBuffer();
   headers['Content-Encoding']='gzip';
   compressed=true;
  }catch(e){body=json;delete headers['Content-Encoding']}
 }
 // Audit once per page load, or when explicitly requested; avoid extra multi-megabyte JSON serialization on routine saves.
 // To request the next save audit: window.beCloudPayloadAuditRequested=true.
 // This is diagnostic only; it never changes the saved state or cloud revision.
 if(measure&&data&&typeof data==='object'&&(window.beCloudPayloadAuditRequested===true||(window.beCloudPayloadAuditSaveCount=(window.beCloudPayloadAuditSaveCount||0)+1)===1)){
  window.beCloudPayloadAuditRequested=false;
  const auditStart=performance.now();
  const previousAudit=window.beCloudPayloadAuditSnapshot||null;
  try{const sizes=Object.entries(data).map(([key,value])=>({key,bytes:JSON.stringify(value)?.length||0})).sort((a,b)=>b.bytes-a.bytes);window.beCloudPayloadAudit=sizes.slice(0,10);
   const currentAudit=Object.fromEntries(sizes.map(item=>[item.key,item.bytes]));
   window.beCloudPayloadAuditGrowth=sizes.map(item=>({key:item.key,bytes:item.bytes,delta:previousAudit===null?null:item.bytes-(previousAudit[item.key]||0)})).sort((a,b)=>(b.delta||0)-(a.delta||0)).slice(0,10);
   window.beCloudPayloadAuditSnapshot=currentAudit;
   const results=Array.isArray(data.gameResults)?data.gameResults:[];
   const sample=results.slice(-Math.min(20,results.length));
   const sampleBytes=sample.reduce((n,g)=>n+JSON.stringify(g).length,0);
   const broadcastBytes=sample.reduce((n,g)=>n+JSON.stringify(g.broadcastEvents||[]).length,0);
   window.beCloudGameResultsAudit={games:results.length,sampleGames:sample.length,sampleBytes,broadcastBytes,broadcastShare:sampleBytes?Math.round(broadcastBytes/sampleBytes*100):0};
  }catch(_){}finally{window.beCloudPayloadAuditMs=Math.round((performance.now()-auditStart)*10)/10}
 }
 // The old audit was sampled once per page; never show that stale PATCH size
 // beside today's upload. Derive set size from the existing wire JSON without
 // serializing the multi-megabyte set object again.
 if(measure&&method==='PATCH'&&data?.set&&json){
  const overhead=JSON.stringify({...data,set:null}).length-4;
  window.beCloudPayloadAudit=[{key:'set',bytes:json.length-overhead},{key:'unset',bytes:JSON.stringify(data.unset||[]).length},{key:'protocol',bytes:JSON.stringify(data.protocol)?.length||0}];
 }
 const encodedAt=measure?performance.now():0;
 let response=await fetch(API+path,{method,headers,body,cache:'no-store'});
 const firstStatus=response.status;
 const firstRequestMs=measure?performance.now()-encodedAt:0;
 let retriedUncompressed=false;
 if(compressed&&(response.status===400||response.status===415)){
  gzipSaveSupported=false;
  gzipRejectedStatus=response.status;
  retriedUncompressed=true;
  delete headers['Content-Encoding'];
  response=await fetch(API+path,{method,headers,body:json,cache:'no-store'});
 }
 const receivedAt=measure?performance.now():0;
 const serverTiming=measure?response.headers.get('Server-Timing'):null;
 const serverMs=serverTiming;
 const resourceTiming=measure?performance.getEntriesByName(API+path,'resource').slice(-1)[0]:null;
 const timingBreakdown=resourceTiming?{
  dns:Math.max(0,resourceTiming.domainLookupEnd-resourceTiming.domainLookupStart),
  connect:Math.max(0,resourceTiming.connectEnd-resourceTiming.connectStart),
  requestToResponse:Math.max(0,resourceTiming.responseStart-resourceTiming.requestStart),
  download:Math.max(0,resourceTiming.responseEnd-resourceTiming.responseStart),
  duration:resourceTiming.duration,
  detailed:resourceTiming.responseStart>0&&resourceTiming.requestStart>0
 }:null;
 let result={};try{result=await response.json()}catch(_){}
 if(measure){window.beCloudSaveTiming={method,serialize:serializedAt-start,compress:encodedAt-serializedAt,network:receivedAt-encodedAt,response:performance.now()-receivedAt,bytes:json?.length||0,transferred:typeof body==='string'?body.length:body?.byteLength||0,compressed:compressed&&!retriedUncompressed,compressionAttempted:compressed,retriedUncompressed,firstStatus,firstRequestMs,gzipRejectedStatus,serverMs,timingBreakdown,finalStatus:response.status};}
 if(!response.ok){
  if(response.status===401)forgetCloudLogin();
  const code=typeof result.error==='string'?result.error:'HTTP '+response.status;
  const err=Error(code);err.status=response.status;err.code=code;err.path=path;err.retryAfterMs=cloudRetryDelay(response);throw err;
 }
 return result;
}
// Read-only capability inspection for a future revision-safe incremental save API.
// Never sends a PATCH or modifies a cloud save. The existing full PUT remains authoritative.
window.beInspectIncrementalSaveSupport=async()=>{
 if(!token||!verified)throw Error('클라우드 로그인 후 실행하세요');
 const started=performance.now();
 const response=await fetch(API+'/v2/saves/main',{
  method:'OPTIONS',headers:{Accept:'application/json',Authorization:'Bearer '+token},cache:'no-store'
 });
 const allow=response.headers.get('Allow')||'';
 const acceptPatch=response.headers.get('Accept-Patch')||'';
 const accessControl=response.headers.get('Access-Control-Allow-Methods')||'';
 const methods=[allow,accessControl].join(',').split(/[\\s,]+/).filter(Boolean);
 const result={status:response.status,allow,acceptPatch,accessControl,
  patchAdvertised:methods.some(m=>m.toUpperCase()==='PATCH'),
  patchSchemaVerified:false,revisionConflictSafetyVerified:false,
  safeToEnableIncrementalSave:false,ms:Math.round(performance.now()-started),
  note:'Read-only OPTIONS probe. PATCH advertisement alone does not establish a safe delta-save contract.'};
 window.beIncrementalSaveSupport=result;return result;
};
const revisionOf=x=>{const n=Number(x?.revision??x?.rev??x?.saveRevision);return Number.isSafeInteger(n)&&n>=0?n:null};
// Authenticated read-only server status: no archive download or game-state mutation.
window.beFetchServerViewStatus=async function(){
 if(!token)throw Error('클라우드 로그인 후 실행하세요');
 const response=await fetch(API+'/v2/view/status',{
  method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'
 });
 let payload={};try{payload=await response.json()}catch(_){ }
 if(!response.ok){const error=Error(payload.error||'서버 상태 조회 실패: HTTP '+response.status);error.status=response.status;throw error;}
 if(!Number.isSafeInteger(payload.revision)||!Number.isSafeInteger(payload.year)||!Number.isSafeInteger(payload.day))throw Error('서버 상태 응답 형식이 올바르지 않습니다');
 return Object.freeze({revision:payload.revision,year:payload.year,day:payload.day,teamId:payload.teamId??null,watchedCompletedDay:payload.watchedCompletedDay??null,updatedAt:payload.updatedAt??null,readOnly:true});
};
// Optional read-only home projection. Does not load or mutate full game state.
window.beFetchServerHomeView=async function(){
 if(!token)throw Error('클라우드 로그인 후 실행하세요');
 const response=await fetch(API+'/v2/view/home',{
  method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'
 });
 let payload={};try{payload=await response.json()}catch(_){}
 if(!response.ok){const error=Error(payload.error||'서버 홈 조회 실패: HTTP '+response.status);error.status=response.status;throw error;}
 if(!Number.isSafeInteger(payload.revision)||!Number.isSafeInteger(payload.year)||!Number.isSafeInteger(payload.day)||!Number.isSafeInteger(payload.teamId)||payload.team?.id!==payload.teamId||typeof payload.team.name!=='string')throw Error('서버 홈 응답 형식이 올바르지 않습니다');
 const t=payload.team;
 return Object.freeze({revision:payload.revision,year:payload.year,day:payload.day,teamId:payload.teamId,
  updatedAt:payload.updatedAt??null,team:Object.freeze({id:t.id,name:t.name,city:t.city??null,stadium:t.stadium??null,wins:t.wins??null,losses:t.losses??null,draws:t.draws??null,fans:t.fans??null}),readOnly:true});
};
async function snapshot(){
 if(window.beServerGameCapability?.compressedSnapshot){
  try{const result=await call('/v2/engine/snapshot');if(result.compressedNative){result.save=compressedNativeWire(result.save,{decode:encoded=>window.fflate.strFromU8(window.fflate.gunzipSync(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))))});return result}}catch(e){if(e.status!==404)throw e}
 }
 try{return await call('/v2/saves/main?wireFormat=server-json-v1')}catch(e){if(e.status===404)return null;throw e}
}
// Read-only verification against the actual server snapshot; never overwrites the running game.
function canonicalCloudValue(value){
 return JSON.stringify(value,function(_key,v){
  if(v&&typeof v==='object'&&!Array.isArray(v)){
   const ordered={};for(const k of Object.keys(v).sort())ordered[k]=v[k];return ordered;
  }
  return v;
 });
}
window.beVerifyCloudServer=async()=>{
 if(!token||!verified||revision===null)throw Error('먼저 클라우드 저장을 정상적으로 불러와야 합니다');
 const start=performance.now();
 const remote=await snapshot();
 if(!remote?.save)throw Error('서버에 저장된 게임이 없습니다');
 const serverRevision=revisionOf(remote);
 const restored=await unpackReplayResults(await unpackCloudShards(await unpackLeagueShards(await unpackAmateurBuckets(await unpackHistoryShards(await unpackAuxiliaryFields(structuredClone(remote.save)))))));
 const current=baseline?.save;
 if(!current)throw Error('비교할 현재 게임 저장 상태가 없습니다');
 const keys=[...new Set([...auxiliarySaveFields,...Object.keys(shardArrayFields),...leagueShardFields,'teams','season','date','year','events'])].filter(k=>current[k]!==undefined||restored[k]!==undefined);
 const mismatches=keys.filter(k=>canonicalCloudValue(current[k])!==canonicalCloudValue(restored[k]));
 const result={ok:serverRevision===revision&&mismatches.length===0,revisionMatches:serverRevision===revision,serverRevision,localRevision:revision,checked:keys,mismatches,gameResultsCount:Array.isArray(restored.gameResults)?restored.gameResults.length:null,ms:Math.round(performance.now()-start),note:'Read-only server GET; current game state unchanged'};
 window.beCloudServerAudit=result;
 return result;
};
async function restoreServerWireChanges(wire,previous,decoded,delta){
 if(isNativeSave(wire))return restoreNativeSave(wire,{previousWire:previous,previousState:decoded,changedKeys:[...Object.keys(delta.set),...delta.unset]});
 if(!decoded)return unpackReplayResults(await unpackCloudShards(await unpackLeagueShards(await unpackAmateurBuckets(await unpackHistoryShards(await unpackAuxiliaryFields(structuredClone(wire)))))));
 const changed=new Set([...Object.keys(delta.set),...delta.unset]),partial={...wire},reused={};
 // Replay history grows all season. Decode changed chunks only, retaining the
 // already decoded games for byte-identical chunks from the exact prior revision.
 const games=wire.beShardManifest?.fields?.gameResults,oldGames=previous.beShardManifest?.fields?.gameResults;
 if(games&&!games.kind&&oldGames&&!oldGames.kind&&Number.isSafeInteger(games.size)&&games.size>0&&games.size===oldGames.size&&Number.isSafeInteger(games.length)&&games.length>=0&&Number.isSafeInteger(games.count)&&games.count<=100000&&games.count===Math.ceil(games.length/games.size)&&Array.isArray(decoded.gameResults)&&decoded.gameResults.length===oldGames.length&&!changed.has('gameResults')&&!wire.bePackedAux_gameResults){
  const chunks=await mapCloudWork(Array.from({length:games.count},(_,i)=>i),6,async i=>{
   const key='beShard_gameResults_'+i,start=i*games.size,length=Math.min(games.size,games.length-start);
   if(typeof wire[key]==='string'&&wire[key]===previous[key]&&start+length<=decoded.gameResults.length)return decoded.gameResults.slice(start,start+length);
   const part=await unpackCloudShards({beShardManifest:{version:1,fields:{gameResults:{count:1,length,size:games.size}}},beShard_gameResults_0:wire[key]});
   return part.gameResults;
  });
  reused.gameResults=chunks.flat();
  partial.beShardManifest={...wire.beShardManifest,fields:{...wire.beShardManifest.fields}};delete partial.beShardManifest.fields.gameResults;
  for(const key of Object.keys(partial))if(key.startsWith('beShard_gameResults_'))delete partial[key];
 }

 const families=[
  {manifest:'beShardManifest',prefixes:['beShard_'],roots:meta=>Object.keys(meta.fields||{})},
  {manifest:'beLeagueShardManifest',prefixes:['beLeaguePart_','beLeagueRows_','beLeagueDay_'],roots:meta=>Object.keys(meta.fields||{})},
  {manifest:'beAmateurBucketManifest',prefixes:['beAmateurBucket_','beAmateurYear_'],roots:()=>['amateurCareerArchive']},
  {manifest:'beHistoryShardManifest',prefixes:['beHistorySeason_','beHistoryField_'],roots:()=>['history']}
 ];
 for(const family of families){
  const metadata=wire[family.manifest];
  if(!metadata||!previous[family.manifest])continue;
  const belongs=key=>key===family.manifest||family.prefixes.some(prefix=>key.startsWith(prefix));
  const roots=family.roots(metadata);
  if([...changed].some(key=>belongs(key)||roots.includes(key))||roots.some(key=>!Object.hasOwn(decoded,key)))continue;
  for(const key of Object.keys(partial))if(belongs(key))delete partial[key];
  for(const key of roots)reused[key]=decoded[key];
 }
 for(const key of auxiliarySaveFields){const packed='bePackedAux_'+key;
  if(typeof wire[packed]==='string'&&!changed.has(packed)&&!changed.has(key)&&!changed.has('bePackedAuxiliaryGzip')&&Object.hasOwn(decoded,key)){delete partial[packed];reused[key]=decoded[key]}
 }
 const restored=await unpackReplayResults(await unpackCloudShards(await unpackLeagueShards(await unpackAmateurBuckets(await unpackHistoryShards(await unpackAuxiliaryFields(structuredClone(partial)))))));
 return {...restored,...reused};
}
async function check(){if(!token)throw Error('클라우드 로그인이 필요합니다');const s=await snapshot();const rev=s?revisionOf(s):0;if(rev===null)throw Error('서버 저장 버전 확인 실패');revision=rev;verified=true;acknowledgedWireSave=s?.save||null;acknowledgedObjectJson=null;acknowledgedObjectJsonSource=null;const restored=s?.save&&!s.save.beServerSlotEmpty?(isNativeSave(s.save)?restoreNativeSave(s.save):await unpackReplayResults(await unpackCloudShards(await unpackLeagueShards(await unpackAmateurBuckets(await unpackHistoryShards(await unpackAuxiliaryFields(structuredClone(s.save)))))))):null;baseline={save:restored,revision:rev};return restored}
// Read-only cloud consistency audit. Never overwrites game state or save revision.
window.beAuditCloudConsistency=async function(){
 if(!token||!verified)throw Error('클라우드 로그인이 필요합니다');
 const remote=await snapshot();
 if(!remote?.save)return {ok:false,reason:'server save missing'};
 const serverRev=revisionOf(remote);
 // Compare two immutable wire snapshots. baseline.save points at the mutable
 // simulation state and can change after the save, producing false team diffs.
 const expected=acknowledgedWireSave;
 if(!expected)return {ok:false,reason:'acknowledged wire snapshot unavailable',serverRev,clientRev:revision};
 const actual=remote.save;
 const keys=[...new Set([...Object.keys(expected),...Object.keys(actual)])].sort();
 const canonical=value=>JSON.stringify(value,function(k,v){
  if(v&&typeof v==='object'&&!Array.isArray(v)){
   const ordered={};for(const name of Object.keys(v).sort())ordered[name]=v[name];return ordered;
  }return v;
 });
 const differences=[];
 for(const key of keys){
  if(canonical(expected[key])!==canonical(actual[key]))
   differences.push({field:key,localLength:Array.isArray(expected[key])?expected[key].length:null,serverLength:Array.isArray(actual[key])?actual[key].length:null});
 }
 const result={ok:serverRev===revision&&differences.length===0,clientRev:revision,serverRev,
  differences,teamDetails:[],checked:keys,comparison:'last acknowledged wire snapshot vs server wire snapshot',
  readOnly:true,at:new Date().toISOString()};
 window.beCloudTeamDiff=[];
 window.beCloudConsistencyAudit=result;
 return result;
};

// Register diagnostics at module initialization, including immediately after login/load.
// Audit only the most recent packed save; never mutate or transmit game data.
let lastPackingAuditPayload=null,lastPackingAuditState=null;
// On-demand, read-only round-trip audit. No extra network calls or mutations to live state.
window.beVerifyCloudPacking=async()=>{
 if(!lastPackingAuditPayload||!lastPackingAuditState)return {ok:false,reason:'No in-memory packed save yet. Save one game day, then retry.',readOnly:true};
 const start=performance.now();
 const snapshot=JSON.parse(JSON.stringify(lastPackingAuditPayload));
 await unpackReplayResults(await unpackCloudShards(await unpackLeagueShards(await unpackAmateurBuckets(await unpackHistoryShards(await unpackAuxiliaryFields(snapshot))))));
 const keys=[...new Set([...auxiliarySaveFields,...Object.keys(shardArrayFields),...leagueShardFields,'amateurCareerArchive'])];
 // Compare canonical JSON semantics, not object insertion order. Packed replay
 // events are restored after the auxiliary archive, changing property order.
 const canonical=value=>JSON.stringify(value, function(key,v){
  if(v&&typeof v==='object'&&!Array.isArray(v)){
   const ordered={};for(const k of Object.keys(v).sort())ordered[k]=v[k];return ordered;
  }
  return v;
 });
 const mismatches=keys.filter(key=>canonical(snapshot[key])!==canonical(lastPackingAuditState[key]));
 const result={ok:mismatches.length===0,checked:keys.filter(key=>lastPackingAuditState[key]!==undefined),mismatches,ms:Math.round(performance.now()-start),source:'latest in-memory save payload; does not test server reload'};
 window.beCloudRoundTripAudit=result;
 return result;
};

export async function cloudSave(state){
 if(window.beServerGameMode===true)throw Error('서버 화면에서는 브라우저 저장을 사용할 수 없습니다.');
 if(!state)throw Error('저장할 게임이 없습니다');
 if(!token||!verified||revision===null)throw Error('클라우드 로그인 또는 저장 상태 확인이 필요합니다');
 // Optimistic concurrency: the server validates If-Match atomically on PUT.
 // Avoid a redundant full snapshot GET before every daily save.
 // A 409/412 still blocks progress and requires a fresh login/load.
 let result;
 let payload;
 const reusableManifests={};
 try{
  const packStarted=performance.now();
  window.beCloudSaveStartAt=packStarted;
  // gameResults is already losslessly gzip-packed by packAuxiliaryFields.
  // Avoid individually gzipping every broadcast and then gzipping the entire archive again.
  // Legacy bePackedBroadcastGzip saves are still decoded by unpackReplayResults on load.
  const replayPacked=state;
  const replayPackedAt=performance.now();
  const stages={};
  const prepare=async(name,work)=>{const start=performance.now();const value=await work(replayPacked);stages[name]=+(performance.now()-start).toFixed(1);return value};
  // These packers produce disjoint wire fields. Overlap their native gzip work;
  // every codec shares the bounded semaphore, so archive work cannot flood it.
  const prepared=await Promise.all([['shardsMs',packCloudShards],['amateurMs',packAmateurBuckets],['leaguesMs',packLeagueShards],['historyMs',packHistoryShards]].map(([name,work])=>prepare(name,work)));
  const combined={...replayPacked};
  for(const part of prepared){
   for(const key of Object.keys(replayPacked))if(!Object.prototype.hasOwnProperty.call(part,key))delete combined[key];
   for(const [key,value] of Object.entries(part))if(!Object.prototype.hasOwnProperty.call(replayPacked,key)||value!==replayPacked[key])combined[key]=value;
  }
  const auxiliaryAt=performance.now();payload=await packAuxiliaryFields(combined);
  const auxiliaryPackedAt=performance.now();
  window.beCloudPackingStages={...stages,auxiliaryMs:+(auxiliaryPackedAt-auxiliaryAt).toFixed(1),totalMs:+(auxiliaryPackedAt-packStarted).toFixed(1),overlapped:true,deepPlayerDiagnostics:window.beCloudDeepPlayerDiagnostics===true};
  lastPackingAuditPayload=payload;
  lastPackingAuditState=state;
  // Use PATCH only when a full, server-acknowledged baseline exists.
  // Compare the exact packed wire fields, not the mutable in-game state.
  const deltaStarted=performance.now();
  const payloadJson=incrementalSaveSupported&&acknowledgedWireSave?cloudObjectJson(payload):new Map(),beforeJson=acknowledgedObjectJsonSource===acknowledgedWireSave?acknowledgedObjectJson:null;
  const delta=incrementalSaveSupported?makeCloudDelta(acknowledgedWireSave,payload,{current:payloadJson,previous:beforeJson}):null;
  if(delta)for(const key of Object.keys(payload))if(/^be.*Manifest$/.test(key)&&payload[key]&&typeof payload[key]==='object'&&!Object.prototype.hasOwnProperty.call(delta.set,key)&&Object.prototype.hasOwnProperty.call(acknowledgedWireSave,key))reusableManifests[key]=acknowledgedWireSave[key];
  const deltaJson=delta?JSON.stringify(delta):null;
  const deltaEncodedAt=performance.now();
  // Estimate full size without another multi-megabyte JSON.stringify.
  // The estimate is conservative for normal ASCII keys and compressed shards.
  const fullJsonLength=delta?Object.entries(payload).reduce((n,[key,value])=>
   n+JSON.stringify(key).length+1+(typeof value==='string'?value.length+2:cloudFieldJson(value,key,payloadJson)?.length||4)+1,1):0;
  const useDelta=!!deltaJson&&deltaJson.length<fullJsonLength*.85;
  window.beCloudDeltaPrepTiming={compareAndEncodeMs:+(deltaEncodedAt-deltaStarted).toFixed(1),fullSizeEstimateMs:+(performance.now()-deltaEncodedAt).toFixed(1),changedFields:delta?Object.keys(delta.set).length:0,deltaBytes:deltaJson?.length||0,fullBytesEstimated:fullJsonLength};
  // Record what actually changes; the full snapshot size is not the upload size.
  // Field-level diagnostics identify whether a finer-grained protocol is worthwhile.
  // A field-by-field breakdown of the actual PATCH payload. Avoid re-stringifying
  // already-encoded shards; the size of their JSON value is length + two quotes.
  const changedFields=delta?Object.entries(delta.set).map(([key,value])=>({
   key,bytes:typeof value==='string'?value.length+2:cloudFieldJson(value,key,payloadJson)?.length||0
  })).sort((a,b)=>b.bytes-a.bytes):[];
  const changedGroups=Object.create(null);
  for(const {key,bytes} of changedFields){
   const group=(key.startsWith('beLeaguePart_')||key.startsWith('beLeagueRows_')||key.startsWith('beLeagueDay_'))?'league archive':
    key.startsWith('beShard_trainingReports_month_')?'monthly training reports':
    key.startsWith('beShard_clubTransactionArchive_')?'transaction archive':
    key.startsWith('beShard_')?'player/game shards':
    key.startsWith('beAmateur')?'amateur archive':
    key.startsWith('bePackedAux_')?'auxiliary archive':'other state';
   const entry=changedGroups[group]||(changedGroups[group]={fields:0,bytes:0});
   entry.fields++;entry.bytes+=bytes;
  }
  window.beCloudPatchBreakdown=Object.entries(changedGroups).map(([group,value])=>({group,...value})).sort((a,b)=>b.bytes-a.bytes);
  // Read-only diagnosis of large game-result chunks. No save format changes.
  // Compute only when explicitly requested to avoid adding daily JSON overhead.
  if(window.beCloudGameShardDiagnosticsRequested===true){
   window.beCloudGameShardDiagnosticsRequested=false;
   const games=state?.gameResults;
   const rows=[];
   if(Array.isArray(games)){
    const shardSize=shardArrayFields.gameResults;
    const changedIndices=new Set(changedFields.filter(x=>/^beShard_gameResults_\\d+$/.test(x.key)).map(x=>Number(x.key.slice('beShard_gameResults_'.length))));
    const count=Math.ceil(games.length/shardSize);
    const candidates=Array.from({length:count},(_,i)=>i).sort((a,b)=>Number(changedIndices.has(b))-Number(changedIndices.has(a))||b-a).slice(0,5);
    for(const index of candidates){
     const subset=games.slice(index*shardSize,(index+1)*shardSize);
     const propertySizes=Object.create(null);
     let rawBytes=0;
     for(const game of subset){
      for(const [key,value] of Object.entries(game||{})){
       const size=JSON.stringify(value)?.length||0;
       propertySizes[key]=(propertySizes[key]||0)+size;
       rawBytes+=size;
      }
     }
     const shard='beShard_gameResults_'+index;
     rows.push({shard,games:subset.length,changed:changedIndices.has(index),
      encodedBytes:changedFields.find(x=>x.key===shard)?.bytes??null,rawBytes,
      largestProperties:Object.entries(propertySizes).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([key,bytes])=>({key,bytes}))});
    }
   }
   window.beCloudGameShardDiagnosis=rows;
  }
  // Inspect only the changed independent-league field; do not mutate the save.
  // Capture sizes by season/subtree to select a safe lossless sharding scheme.
  if(delta?.set&&Object.prototype.hasOwnProperty.call(delta.set,'independentBaseball')){
   const root=delta.set.independentBaseball;
   const rows=[];
   if(root&&typeof root==='object'){
    for(const [key,value] of Object.entries(root)){
     const size=JSON.stringify(value)?.length||0;
     rows.push({path:key,kind:Array.isArray(value)?'array':typeof value,
      entries:Array.isArray(value)?value.length:value&&typeof value==='object'?Object.keys(value).length:0,bytes:size});
     if(value&&typeof value==='object'&&!Array.isArray(value)){
      for(const [child,part] of Object.entries(value)){
       rows.push({path:key+'/'+child,kind:Array.isArray(part)?'array':typeof part,
        entries:Array.isArray(part)?part.length:part&&typeof part==='object'?Object.keys(part).length:0,
        bytes:JSON.stringify(part)?.length||0});
      }
     }
    }
   }
   window.beIndependentBaseballPayloadShape=rows.sort((a,b)=>b.bytes-a.bytes);
  }
  window.beCloudDeltaTiming={compareMs:+(performance.now()-deltaStarted).toFixed(1),
   fullBytes:fullJsonLength,deltaBytes:deltaJson?.length||0,used:useDelta,
   changedFieldCount:changedFields.length,changedFields:changedFields.slice(0,12),
   removedFields:delta?.unset||[]};
  const uploadStarted=performance.now();
  // A failed fetch may mean the server committed but the response was lost.
  // Read the authoritative revision before any retry. Never replay an uncertain write.
  const guardedUpload=async(method,data,wireJson)=>{
   let lastError;
   for(let attempt=0;attempt<3;attempt++){
    try{return await call('/v2/saves/main',method,data,revision,wireJson)}
    catch(error){
     if(error.status!==undefined)throw error;
     lastError=error;
     let remote;
     try{remote=await snapshot()}catch(checkError){
      if(checkError.status===401||checkError.status===409||checkError.status===412)verified=false;
      throw Error('저장 응답이 끊겼고 서버 저장 여부를 확인하지 못했습니다. 재로그인 전에는 다시 진행하지 마세요: '+(checkError.message||error.message));
     }
     const remoteRevision=revisionOf(remote);
     if(remoteRevision===null){verified=false;throw Error('저장 서버의 버전을 확인하지 못했습니다. 재로그인이 필요합니다')}
     if(remoteRevision!==revision){
      // Compare the exact packed wire snapshot, not the live mutable game.
      if(remoteRevision===revision+1&&remote?.save&&canonicalCloudValue(remote.save)===canonicalCloudValue(payload)){
       window.beCloudSaveRecovery={status:'confirmed-committed',attempt:attempt+1,revision:remoteRevision};
       return {revision:remoteRevision};
      }
      verified=false;
      throw Error('서버 저장 버전이 변경되었습니다. 데이터 충돌 방지를 위해 진행을 중단합니다. 다시 로그인하여 확인하세요');
     }
     if(attempt===2)break;
     await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
    }
   }
   throw Error('저장 서버 연결이 반복해서 끊겼습니다. 서버에는 저장되지 않은 것으로 확인했으나 현재 진행을 중단합니다: '+(lastError?.message||'network error'));
  };
  if(useDelta){
   try{result=await guardedUpload('PATCH',delta,deltaJson);}
   catch(e){
    // Only a definite unsupported-method response permits a safe full PUT retry.
    // Never retry an ambiguous network failure or a revision conflict.
    if(e.status!==404&&e.status!==405&&e.status!==501)throw e;
    incrementalSaveSupported=false;
    result=await guardedUpload('PUT',payload);
   }
  }else result=await guardedUpload('PUT',payload);
  window.beCloudSaveStages={...window.beCloudPackingStages,deltaMs:+(uploadStarted-deltaStarted).toFixed(1),uploadMs:+(performance.now()-uploadStarted).toFixed(1),totalMs:+(performance.now()-packStarted).toFixed(1),method:window.beCloudSaveTiming?.method||null,uploadBytes:window.beCloudSaveTiming?.transferred||0};
  window.beCloudDeltaTiming.actualMethod=window.beCloudSaveTiming?.method||null;
  window.beCloudDeltaTiming.actualUploadBytes=window.beCloudSaveTiming?.transferred||0;
  window.beCloudPackingTiming={replay:Math.round((replayPackedAt-packStarted)*10)/10,auxiliary:Math.round((auxiliaryPackedAt-replayPackedAt)*10)/10,total:Math.round((auxiliaryPackedAt-packStarted)*10)/10};
 }
 catch(e){if(e.status===409||e.status===412)verified=false;throw e}
 const next=revisionOf(result);
 if(next===null){verified=false;throw Error('서버 저장 성공 응답의 버전이 확인되지 않았습니다. 다시 로그인하여 상태를 확인하세요')}
 const snapshotStarted=performance.now();
 // Packed strings are immutable: retain them without copying megabytes of base64.
 // Clone all mutable fields together, preserving their cross-field aliases.
 const mutable={};
 for(const [key,value] of Object.entries(payload))if(value!==null&&typeof value==='object'&&!Object.prototype.hasOwnProperty.call(reusableManifests,key))mutable[key]=value;
 const detached=structuredClone(mutable);
 revision=next;acknowledgedWireSave={...payload,...detached,...reusableManifests};acknowledgedObjectJson=incrementalSaveSupported?cloudObjectJson(acknowledgedWireSave):null;acknowledgedObjectJsonSource=acknowledgedWireSave;baseline={save:state,revision:next};
 window.beCloudSaveStages={...window.beCloudSaveStages,postSaveCloneMs:+(performance.now()-snapshotStarted).toFixed(1),fullSaveMs:+(performance.now()-window.beCloudSaveStartAt).toFixed(1)};if(window.beCloudSaveTiming?.finalStatus>=200&&window.beCloudSaveTiming.finalStatus<300)recordCloudPayload(window.beCloudSaveTiming.bytes);return result;
}
// Original-screen server mode is opt-in until all management commands migrate.
async function packOriginalServerBackup(state){
 const base=state,combined={...base};
 const prepared=await Promise.all([packCloudShards,packAmateurBuckets,packLeagueShards,packHistoryShards].map(fn=>fn(base)));
 for(const part of prepared){for(const key of Object.keys(base))if(!Object.hasOwn(part,key))delete combined[key];for(const [key,value] of Object.entries(part))if(!Object.hasOwn(base,key)||value!==base[key])combined[key]=value}
 return packAuxiliaryFields(combined);
}
async function configureOriginalServerScreen(){
 window.beServerGameMode=true; // Fail closed while checking server authority.
 const client=createServerDayClient({api:API,wireFormat:'server-json-v1',wirePatch:true,getSession:()=>({token,username,expiresAt:Date.now()+60000}),storage:sessionStorage});
 const saves=createServerSaveClient({api:API,getSession:()=>({token,username}),storage:sessionStorage});
 const capability=await client.status();
 window.beServerGameCapability={...capability,preparation:null};
 window.beServerGameMode=window.beServerGamePreview===true||capability.enabled===true||capability.serverOwned===true;
 if(!window.beServerGameMode)return;
 window.beReloadServerGame=async()=>{const data=await check();window.beServerGameCapability={...await client.status(),preparation:null};if(!data)throw Error('서버에 저장된 게임이 없습니다.');return data};
 window.beExecuteServerGameCommand=async command=>{
  if(!window.beServerGameCapability?.canAdvance)throw Error('서버 변경 기능이 아직 활성화되지 않았습니다.');
  await client.command(revision,command);
  return window.beReloadServerGame();
 };
 window.beNewServerGame=async teamId=>{
  if(!window.beServerGameCapability?.enabled)throw Error('서버 새 게임 기능이 아직 활성화되지 않았습니다.');
  await saves.perform(revision,'new-game',{teamId},'team:'+teamId);return window.beReloadServerGame();
 };
 window.beResetServerGame=async()=>{
  if(!window.beServerGameCapability?.enabled)throw Error('서버 초기화 기능이 아직 활성화되지 않았습니다.');
  await saves.perform(revision,'reset',{confirm:true},'reset-confirmed');await check();
 };
 window.beRestoreServerGame=async(data,raw)=>{
  if(!window.beServerGameCapability?.enabled)throw Error('서버 복원 기능이 아직 활성화되지 않았습니다.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),n=>n.toString(16).padStart(2,'0')).join('');
  await saves.perform(revision,'restore',{save:await packOriginalServerBackup(data)},digest);return window.beReloadServerGame();
 };
 // Receipt recovery reads metadata only, and never executes a new operation.
 const recovered=await saves.recover();if(recovered)window.beRecoveredServerSave=await check();
 window.beAdvanceServerGame=async()=>{
  if(!window.beServerGameCapability?.canAdvance)throw Error('서버 하루 진행 기능이 아직 활성화되지 않았습니다.');
  const started=performance.now(),beforeRevision=revision;
  window.beServerDayProgress?.('서버 계산·저장 중');
  const result=await client.advance(revision),responseAt=performance.now();
  window.beServerDayProgress?.('화면 데이터 반영 중');
  let next,incremental=false;
  const delta=result.wireDelta;
  if(delta&&acknowledgedWireSave&&revision===beforeRevision&&delta.fromRevision===revision&&delta.toRevision===result.rev&&delta.set&&typeof delta.set==='object'&&!Array.isArray(delta.set)&&Array.isArray(delta.unset)){
   const forbidden=key=>['__proto__','constructor','prototype'].includes(key);
   if(Object.keys(delta.set).some(forbidden)||delta.unset.some(key=>typeof key!=='string'||forbidden(key)))throw Error('서버 변경 데이터 형식 오류');
   const wire=copyNativeWire(acknowledgedWireSave,delta.set);
   if(delta.patches){for(const [key,ops] of Object.entries(delta.patches)){if(forbidden(key)||!Object.hasOwn(acknowledgedWireSave,key)||!Array.isArray(ops))throw Error('서버 변경 데이터 형식 오류');Object.defineProperty(wire,key,{value:applyNativeValuePatch(acknowledgedWireSave[key],ops),enumerable:true,writable:true,configurable:true});delta.set[key]=wire[key]}}
   for(const key of delta.unset)delete wire[key];
   next=await restoreServerWireChanges(wire,acknowledgedWireSave,baseline?.save,delta);
   revision=result.rev;verified=true;acknowledgedWireSave=wire;acknowledgedObjectJson=null;acknowledgedObjectJsonSource=null;baseline={save:next,revision};
   window.beServerGameCapability={...window.beServerGameCapability,revision,hasSave:true,canAdvance:true};incremental=true;
  }else next=await window.beReloadServerGame();

  window.beLastServerDayTiming={totalMs:performance.now()-started,responseMs:responseAt-started,refreshMs:performance.now()-responseAt,incremental,server:result.day?.timing||null,http:result.httpTiming||null,enginePhases:result.day?.enginePhases||null};
  return next;
 };
}
export async function cloudGate(onReady){
 const overlay=document.createElement('div');overlay.id='be-cloud-gate';
 overlay.className='cloud-gate';
 const card=document.createElement('section');card.className='cloud-gate-card';
 const title=document.createElement('h2');title.textContent='BASEBALL EMPIRE';
 const intro=document.createElement('p');intro.textContent='클라우드 계정에 로그인해야 게임을 시작할 수 있습니다.';
 const name=document.createElement('input'),pass=document.createElement('input'),confirmPass=document.createElement('input');
 let signup=false;
 for(const [element,label] of [[name,'아이디'],[pass,'비밀번호'],[confirmPass,'비밀번호 확인']])element.setAttribute('aria-label',label);
 name.placeholder='아이디';name.autocomplete='username';
 for(const input of [name,pass,confirmPass]){input.setAttribute('autocapitalize','none');input.setAttribute('autocorrect','off');input.spellcheck=false;}
 pass.placeholder='비밀번호';pass.type='password';pass.autocomplete='current-password';confirmPass.type='password';confirmPass.placeholder='비밀번호 확인';confirmPass.autocomplete='new-password';confirmPass.hidden=true;
 const button=document.createElement('button');button.textContent='로그인';button.className='cloud-gate-submit';
 const toggle=document.createElement('button');toggle.type='button';toggle.textContent='계정이 없나요? 회원가입';toggle.className='cloud-gate-toggle';
 const msg=document.createElement('p');msg.className='cloud-gate-message';
 card.append(title,intro,name,pass,confirmPass,button,toggle,msg);overlay.append(card);document.body.append(overlay);
 const setMode=mode=>{signup=mode;confirmPass.hidden=!mode;button.textContent=mode?'회원가입':'로그인';toggle.textContent=mode?'이미 계정이 있나요? 로그인':'계정이 없나요? 회원가입';pass.autocomplete=mode?'new-password':'current-password';msg.textContent='';};
 toggle.onclick=()=>setMode(!signup);
 let loginPending=false,retryUntil=0,retryTimer=null;
 const refreshRetry=()=>{
  const remaining=retryUntil-Date.now();
  if(remaining>0){button.disabled=true;toggle.disabled=true;button.textContent='다시 시도까지 '+Math.ceil(remaining/1000)+'초';return true;}
  if(retryTimer!==null){clearInterval(retryTimer);retryTimer=null;retryUntil=0;button.disabled=false;toggle.disabled=false;button.textContent=token?'다시 연결':signup?'회원가입':'로그인';}
  return false;
 };
 const start=async()=>{
  // Enter-key handlers call start directly, even when the submit button is disabled.
  if(loginPending||Date.now()<retryUntil)return;
  loginPending=true;const hadSession=!!token;let stage=token?'session':'credentials';
  button.disabled=true;toggle.disabled=true;try{
  if(!token){if(!name.value.trim()||!pass.value)throw Error('아이디와 비밀번호를 입력하세요');let r;
   if(signup){if(!/^[a-zA-Z0-9_]{4,24}$/.test(name.value.trim()))throw Error('아이디는 영문·숫자·밑줄 4~24자로 입력하세요');if(pass.value.length<12||pass.value.length>128)throw Error('비밀번호는 12~128자로 입력하세요');if(pass.value!==confirmPass.value)throw Error('비밀번호 확인이 일치하지 않습니다');r=await call('/v2/auth/register','POST',{username:name.value.trim(),password:pass.value});if(!r.token){r=await call('/v2/auth/login','POST',{username:name.value.trim(),password:pass.value})}}
   else r=await call('/v2/auth/login','POST',{username:name.value.trim(),password:pass.value});if(!r.token)throw Error('로그인 응답 오류');token=r.token;username=name.value.trim();remember()}
  stage=hadSession?'session':'load';pass.value='';confirmPass.value='';
  await configureOriginalServerScreen();
  let data=await check();
  if(Object.hasOwn(window,'beRecoveredServerSave')){data=window.beRecoveredServerSave;delete window.beRecoveredServerSave;}
  if(data&&(!Array.isArray(data.teams)||data.teams.length!==10||!Array.isArray(data.players)||data.schema!==1))throw Error('서버 저장 데이터 형식이 잘못됐습니다');
  await onReady(data);
  overlay.remove();
  let logout=document.getElementById('be-cloud-logout');
  if(!logout){
   logout=document.createElement('button');logout.id='be-cloud-logout';logout.type='button';logout.textContent='로그아웃';
   logout.className='cloud-account-action';
   logout.style.display=(document.body.classList.contains('be-start-screen')?'':'none');
   new MutationObserver(()=>{logout.style.display=document.body.classList.contains('be-start-screen')?'':'none'}).observe(document.body,{attributes:true,attributeFilter:['class']});
   logout.onclick=async()=>{if(!confirm('로그아웃할까요?'))return;logout.disabled=true;try{await call('/v2/auth/logout','POST')}catch(_){}token=null;username='';revision=null;verified=false;baseline=null;acknowledgedWireSave=null;acknowledgedObjectJson=null;acknowledgedObjectJsonSource=null;remember();location.reload()};
   document.body.append(logout);
  }
  let reset=document.getElementById('be-cloud-reset');
  if(!reset){
   reset=document.createElement('button');reset.id='be-cloud-reset';reset.type='button';reset.textContent='클라우드 초기화';
   reset.className='cloud-account-action cloud-account-action--reset';
   const syncVisibility=()=>{const show=document.body.classList.contains('be-start-screen');logout.style.display=show?'':'none';reset.style.display=show?'':'none'};
   reset.onclick=async()=>{if(!confirm(window.beServerGameMode===true?'현재 게임을 초기화할까요? 기존 저장은 서버에 이전 버전으로 보관됩니다.':'정말 클라우드 저장 데이터를 삭제할까요? 이 작업은 되돌릴 수 없습니다.'))return;if(!confirm(window.beServerGameMode===true?'마지막 확인: 기존 저장을 보관하고 현재 게임을 비웁니다. 계속할까요?':'마지막 확인: 이 계정의 클라우드 게임 저장을 영구 삭제합니다. 계속할까요?'))return;reset.disabled=true;try{if(window.beServerGameMode===true){await window.beResetServerGame();location.reload();return}const current=await snapshot();if(!current){alert('초기화할 클라우드 저장 데이터가 없습니다.');return}const currentRev=revisionOf(current);if(currentRev===null)throw Error('저장 버전을 확인하지 못했습니다');if(!verified||revision!==currentRev)throw Error('다른 기기에서 저장 데이터가 변경됐습니다. 새로고침 후 다시 시도하세요');await call('/v2/saves/main','DELETE',undefined,currentRev);revision=0;verified=true;baseline=null;alert('클라우드 저장 데이터가 삭제되었습니다. 새 게임을 시작할 수 있습니다.');location.reload()}catch(e){alert('클라우드 초기화 실패: '+(e.message||e)+'\n서버가 저장 삭제 API를 지원하는지 확인해야 합니다.')}finally{reset.disabled=false}};
   document.body.append(reset);
   new MutationObserver(syncVisibility).observe(document.body,{attributes:true,attributeFilter:['class']});syncVisibility();
  }
 }catch(e){
  if(e.status===401)forgetCloudLogin();
  const limited=e.status===429||/too many attempts/i.test(String(e.code||e.message||''));
  if(limited){
   msg.textContent='로그인 시도가 너무 많아 일시적으로 제한됐습니다. 반복 시도를 멈추고 잠시 후 다시 시도해 주세요.';
   if(Number.isFinite(e.retryAfterMs)&&e.retryAfterMs>0){retryUntil=Date.now()+e.retryAfterMs;if(retryTimer!==null)clearInterval(retryTimer);retryTimer=setInterval(refreshRetry,250);}
  }else if(stage==='credentials'&&(e.status===401||/invalid credentials/i.test(String(e.code||e.message||'')))){
   msg.textContent='아이디 또는 비밀번호가 일치하지 않습니다. 아이디의 대소문자와 입력 내용을 확인해 주세요.';
  }else if(e.status===401){
   msg.textContent=hadSession?'로그인 세션이 만료됐습니다. 아이디와 비밀번호로 다시 로그인해 주세요.':'로그인 후 서버 인증이 거절됐습니다. 다시 로그인해 주세요.';
  }else msg.textContent='로그인 또는 불러오기 실패: '+(e.message||e);
  if(!token){name.hidden=false;pass.hidden=false;toggle.hidden=false;confirmPass.hidden=!signup;button.textContent=signup?'회원가입':'로그인'}
  else{button.textContent='다시 시도';name.hidden=true;pass.hidden=true}
 }finally{loginPending=false;if(!refreshRetry()){button.disabled=false;toggle.disabled=false}}};
 button.onclick=start;pass.onkeydown=e=>{if(e.key==='Enter'&&!signup)start()};confirmPass.onkeydown=e=>{if(e.key==='Enter'&&signup)start()};
 if(token){name.hidden=true;pass.hidden=true;button.textContent='다시 연결';toggle.hidden=true;msg.textContent='자동 로그인 중입니다.';start()}
}
