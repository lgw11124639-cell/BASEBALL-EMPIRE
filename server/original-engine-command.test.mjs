import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createOriginalEngineSandbox} from './original-engine-sandbox.mjs';
import {runOriginalEngineCommand,validateGameCommand,commandFingerprint} from './original-engine-command.mjs';
const appSource=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const vm=createOriginalEngineSandbox(appSource,{year:2027,day:1,teams:[],players:[],gameResults:[]});
vm.context.structuredClone=structuredClone;
const seed=vm.invoke('world(0)');
test('photo update is detached and leaves date/games unchanged',()=>{
 const command={type:'player-photo',playerId:seed.players[0].id,photo:'data:image/jpeg;base64,/9j/4A=='};
 const out=runOriginalEngineCommand(seed,command,{appSource});
 assert.equal(out.state.players[0].profile.photoData,command.photo);
 assert.notEqual(seed.players[0].profile?.photoData,command.photo);
 assert.equal(out.state.day,seed.day);assert.equal(out.state.year,seed.year);assert.deepEqual(out.state.gameResults,seed.gameResults);
});
test('fan vote uses original rules and a second vote is rejected without mutation',()=>{
 const state=structuredClone(seed);state.history={hallOfFame:[],clubHallVotes:[{id:'vote-test',openedDate:'2027-01-01',status:'투표 중',cast:0,yes:0,no:0}]};
 const cmd={type:'club-hall-vote',voteId:'vote-test',choice:'yes'};
 const out=runOriginalEngineCommand(state,cmd,{appSource});assert.equal(out.state.history.clubHallVotes[0].yes,1);assert.equal(state.history.clubHallVotes[0].yes,0);
 assert.throws(()=>runOriginalEngineCommand(out.state,cmd,{appSource}),/already cast/);
 assert.equal(out.state.history.clubHallVotes[0].yes,1);assert.equal(out.state.day,state.day);
});
test('unsupported commands, arbitrary fields and executable photo content are rejected',()=>{
 for(const command of [{type:'simulateLeagueDay'},{type:'player-photo',playerId:1,photo:'javascript:alert(1)'},{type:'club-hall-vote',voteId:'v',choice:'yes',userId:2}])assert.throws(()=>validateGameCommand(command));
 assert.equal(commandFingerprint({type:'club-hall-vote',voteId:'v',choice:'yes'}),commandFingerprint({choice:'yes',voteId:'v',type:'club-hall-vote'}));
 assert.notEqual(commandFingerprint({type:'club-hall-vote',voteId:'v',choice:'yes'}),commandFingerprint({type:'club-hall-vote',voteId:'v',choice:'no'}));
});
test('all-star ballot is a detached, once-per-day command with no simulation or official record changes',()=>{
 const state=structuredClone(seed);state.year=2028;state.seasonStartDate='2028-01-01';state.day=153;const before=JSON.stringify(state),command={type:'all-star-vote',playerIds:[String(state.players.find(p=>p.level==='1군').id)]};
 const out=runOriginalEngineCommand(state,command,{appSource});assert.equal(out.state.allStarVoting[2028].userBallots.length,1);assert.equal(out.state.day,153);assert.deepEqual(out.state.gameResults,state.gameResults);assert.deepEqual(out.state.history,state.history);assert.equal(JSON.stringify(state),before);assert.throws(()=>runOriginalEngineCommand(out.state,command,{appSource}),/already cast/);
 const closed=structuredClone(state);closed.day=1;assert.throws(()=>runOriginalEngineCommand(closed,command,{appSource}),/closed/);
});
test('all-star ballot command rejects duplicate/oversized/arbitrary input and fingerprints a stable player set',()=>{
 for(const playerIds of [[],Array(25).fill('1'),['1','1'],[{}],[NaN],[Infinity]])assert.throws(()=>validateGameCommand({type:'all-star-vote',playerIds}));
 assert.throws(()=>validateGameCommand({type:'all-star-vote',playerIds:['1'],userId:2}));assert.equal(commandFingerprint({type:'all-star-vote',playerIds:['1','2']}),commandFingerprint({type:'all-star-vote',playerIds:['2','1']}));
});
function compensationSeed(owner=0){const sandbox=createOriginalEngineSandbox(appSource,structuredClone(seed));sandbox.context.structuredClone=structuredClone;sandbox.context.__owner=owner;sandbox.invoke(`state.teamId=__owner;state.year=2036;state.seasonStartDate='2036-01-01';state.day=315;state.players=Array.from({length:34},(_,i)=>({id:i+10,name:'보상 후보 '+i,teamId:1,position:'SS',level:'2군',age:25,joinYear:2020,salary:50000000,profile:{skills:{contact:90-i,power:80-i,eye:80-i,fielding:70,speed:60,arm:60}}}));state.players.push({id:1,name:'FA 선수',teamId:0,level:'FA대기',position:'SS',age:29,joinYear:2020,salary:100000000,profile:{}});for(const t of state.teams)t.budget=10000000000;faCompensationTransfer(state.players.at(-1),0,1,'B',100000000);`);return sandbox.invoke('state');}
test('FA compensation commands preserve date/games and enforce ownership, protected list and one settlement',()=>{
 const s=compensationSeed(),r=s.faCompensations[0],before=JSON.stringify(s),candidate=s.players.find(p=>p.teamId===1&&!r.protectedIds.some(id=>String(id)===String(p.id))),cmd={type:'fa-compensation',compensationId:r.key,choice:'player',playerId:candidate.id};const out=runOriginalEngineCommand(s,cmd,{appSource});assert.equal(JSON.stringify(s),before);assert.equal(out.state.players.find(p=>p.id===candidate.id).teamId,0);assert.equal(out.state.faCompensations[0].amount,100000000);assert.equal(out.state.day,s.day);assert.deepEqual(out.state.gameResults,s.gameResults);assert.throws(()=>runOriginalEngineCommand(out.state,cmd,{appSource}),/unavailable/);assert.throws(()=>runOriginalEngineCommand(s,{...cmd,playerId:r.protectedIds[0]},{appSource}),/invalid/);
 const wrong=structuredClone(s);wrong.teamId=2;assert.throws(()=>runOriginalEngineCommand(wrong,cmd,{appSource}),/unavailable/);
 const protection=compensationSeed(1),pending=protection.faCompensations[0],submitted=runOriginalEngineCommand(protection,{type:'fa-protection',compensationId:pending.key,playerIds:pending.protectedIds},{appSource});assert.equal(submitted.state.faCompensations[0].status,'보상 선택');assert.equal(protection.faCompensations[0].status,'보호명단 제출');assert.equal(submitted.state.day,protection.day);
});
test('FA command schemas reject arbitrary, duplicate, oversized or nonfinite input',()=>{
 for(const command of [{type:'fa-protection',compensationId:'fa',playerIds:[1,1]},{type:'fa-protection',compensationId:'fa',playerIds:Array.from({length:26},(_,i)=>i)},{type:'fa-protection',compensationId:'fa',playerIds:[NaN]},{type:'fa-compensation',compensationId:'fa',choice:'cash',playerId:1},{type:'fa-compensation',compensationId:'fa',choice:'player',playerId:Infinity},{type:'fa-compensation',compensationId:'fa',choice:'cash',teamId:2}])assert.throws(()=>validateGameCommand(command));
 assert.equal(commandFingerprint({type:'fa-protection',compensationId:'fa',playerIds:[2,1]}),commandFingerprint({type:'fa-protection',compensationId:'fa',playerIds:[1,2]}));
});
