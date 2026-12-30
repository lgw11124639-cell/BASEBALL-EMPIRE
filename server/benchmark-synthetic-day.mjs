// Deterministic full-engine benchmark using a disposable generated world only.
// No database, cloud account, HTTP requests or production save is accessed.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import {createOwnedEngineRuntime} from './owned-engine-runtime.mjs';
import {runOriginalEngineDay} from './original-engine-day.mjs';
const args=process.argv.slice(2),option=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1]};
const days=Number(option('--days',3)),day=Number(option('--day',110));
if(!Number.isSafeInteger(days)||days<1||days>7||!Number.isSafeInteger(day)||day<1||day>350)throw Error('Use --days 1..7 and --day 1..350');
const file=resolve(option('--source',new URL('../app.js',import.meta.url).pathname)),source=readFileSync(file,'utf8');
const prefix=`let __benchSeed=12345;const Math=Object.assign(Object.create(globalThis.Math),{random:()=>((__benchSeed=(globalThis.Math.imul(__benchSeed,1664525)+1013904223)>>>0)/4294967296)});const Date=class extends globalThis.Date{constructor(...a){super(...(a.length?a:['2026-11-02T00:00:00Z']))}static now(){return 1793577600000}};\n`;
const appSource=prefix+source,boot=createOwnedEngineRuntime(appSource,{year:2027,day:1,players:[],teams:[],gameResults:[]});
let state=JSON.parse(JSON.stringify(boot.invoke('state=world(0);state.day='+day+';state'))),runtime=null;
console.log(JSON.stringify({stage:'synthetic-day-environment',productionWrites:false,databaseAccess:false,sourceSha256:createHash('sha256').update(source).digest('hex'),cpu:cpus()[0]?.model,days,startingDay:day,syntheticHistoryInitiallyEmpty:true}));
for(let i=0;i<days;i++){
 const started=performance.now(),out=runOriginalEngineDay(state,{appSource},{takeOwnership:true,runtime});
 const json=JSON.stringify(out.state);state=JSON.parse(json);runtime=out.runtime;runtime.park(state);
 console.log(JSON.stringify({stage:'synthetic-day',day:i+1,productionWrites:false,engineMs:out.elapsedMs,totalMs:Math.round(performance.now()-started),stateDigest:createHash('sha256').update(json).digest('hex'),enginePhases:out.result.enginePhases}));
}
