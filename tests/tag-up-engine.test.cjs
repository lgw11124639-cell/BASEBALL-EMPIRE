const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')();
vm.runInContext(`state=world(0);state.day=40;
const b=state.players.filter(p=>p.teamId===0&&p.position!=='P').slice(0,9),f=state.players.filter(p=>p.teamId===1&&p.position!=='P').slice(0,9),pitcher=state.players.find(p=>p.teamId===1&&p.position==='P');
const appearance={p:pitcher,outs:0,er:0,pitchCount:0,battersFaced:0,hits:0,walks:0,strikeouts:0,pitchMix:{}};
const batting={teamId:0,league:'major',batters:b,plan:{first:b},index:0,runs:0,beEvents:[],beSide:'away'};
const fielding={teamId:1,league:'major',batters:f,plan:{first:f},runs:0,usage:[appearance],used:new Set()};
selectPitcher=()=>pitcher;recordPitch=()=>appearance;beAttemptPickoff=()=>null;beCatcherRunningRead=()=>0;officeAI=()=>({manager:{style:'보수'}});batterSkill=(p,k)=>k==='speed'?100:k==='arm'?20:60;
let n=0;pitchingArsenal=()=>({usage:[]});pitchMatchup=()=>({strikeout:1});sharedPlateOutcome=()=>{n++;return {walk:n<=3,baseOnBalls:n<=3,hit:false}};resolveBattedBall=()=>({hit:false,ground:false,bases:1,exitVelocity:115,launchAngle:35,sprayAngle:35,defenderPosition:'RF'});
playHalf(batting,fielding,1,()=>.99);
`,c);
const result=JSON.parse(vm.runInContext('JSON.stringify({runs:batting.runs,outs:appearance.outs,er:appearance.er,batters:b,events:batting.beEvents})',c));
assert.equal(result.runs,2);assert.equal(result.outs,3);assert.equal(result.er,2);
assert.equal(result.batters.reduce((s,p)=>s+(p.runsBattedIn||0),0),2);assert.equal(result.batters.reduce((s,p)=>s+(p.runs||0),0),2);assert.equal(result.batters.reduce((s,p)=>s+(p.sacrificeFlies||0),0),2);assert.equal(result.batters.reduce((s,p)=>s+(p.atBats||0),0),1,'only non-scoring third-out fly counts as an at-bat');
const first=result.events.find(e=>e.tagUpPlay);assert.equal(first.tagUpPlay.runners.length,3);assert.equal(first.rbiDelta,1);assert.equal(first.outcome,'희생플라이');assert.deepEqual(first.battedBall.catchPoint,first.tagUpPlay.catchPoint);assert.equal(result.events.at(-1).tagUpPlay.runners.length,0);
// Existing games are unchanged; this field exists only on newly simulated fly outs.
assert.equal(result.events[0].tagUpPlay,undefined);
console.log('PASS real playHalf records tag-ups, sacrifice flies, runs, RBI, earned runs and pitcher outs');
