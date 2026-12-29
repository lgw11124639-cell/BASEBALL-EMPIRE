const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const {createOwnedEngineRuntime}=await import(pathToFileURL(path.join(__dirname,'../server/owned-engine-runtime.mjs')));
 const {runOriginalEngineDay}=await import(pathToFileURL(path.join(__dirname,'../server/original-engine-day.mjs')));
 const appSource=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
 const boot=createOwnedEngineRuntime(appSource,{year:2027,day:1,players:[],teams:[],gameResults:[]});
 const seed=boot.invoke(`(()=>{
  state=world(0);state.day=2;
  const p=state.players.find(p=>p.teamId===0&&p.level==='1군'&&p.position!=='P');
  p.hits=44;p.homeRuns=9;p.contractSigned=true;
  state.awards={2026:[{playerId:p.id,title:'정규시즌 MVP'}]};
  state.history.seasons={2026:{year:2026,players:[{id:p.id,hits:44,homeRuns:9}],games:[{day:90,away:0,home:1,awayRuns:3,homeRuns:1,awayBatters:[{id:p.id,hits:3}]}]}};
  kpblOffice().cases=[{id:'server-expulsion',playerId:p.id,teamId:0,type:'fixing',scope:'domestic',status:'제명',permanent:true,remaining:0,finalYear:state.year,finalDay:1,year:state.year,day:1,steps:[]}];
  kpblOffice().lastRun=state.year+':2';
  return state;
 })()`);
 const original=JSON.stringify(seed),playerId=seed.awards[2026][0].playerId;
 const archived=JSON.stringify(seed.history.seasons[2026]);
 for(const takeOwnership of [false,true]){
  const input=JSON.parse(original),output=runOriginalEngineDay(input,{appSource},{takeOwnership});
  const p=output.state.players.find(p=>p.id===playerId);
  assert.equal(output.state.day,3,'authoritative request advances exactly one day');
  assert.equal(p.proExpelled,true);assert.equal(p.level,'제명');assert.equal(p.contractSigned,false);
  assert.equal(p.proExpulsion.caseId,'server-expulsion');
  assert.equal(p.proExpulsion.contractsRevokedVersion,1);assert.equal(p.proExpulsion.honorsRevokedVersion,1);
  assert.equal(output.state.awards[2026][0].revoked,true);
  assert.equal(JSON.stringify(output.state.history.seasons[2026]),archived,'completed game and statistical facts survive');
  assert.equal(p.hits,44);assert.equal(p.homeRuns,9);
  if(takeOwnership)assert.equal(output.state,input,'owned API state receives the migration');
  else assert.equal(JSON.stringify(input),original,'detached API input stays untouched');
 }
 assert.equal(JSON.stringify(seed),original);
 console.log('PASS actual authoritative detached/owned server day applies expulsion despite an already-processed governance day, revokes contracts/honors and preserves game facts');
})().catch(error=>{console.error(error);process.exitCode=1;});
