const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
run(`state={players:[]};batterSkill=(p,k)=>p[k]??60;assignedFieldingPosition=(f,p)=>p.position;`);
function plan({speed=90,arm=40,angle=35,ev=115,spray=35,bases=[1,2,3],outs=0,roll=.5,walkoff=false}={}){
 c.input={speed,arm,angle,ev,spray,bases,outs,roll,walkoff};
 return JSON.parse(run(`JSON.stringify(beTagUpPlan({runs:0,batters:[1,2,3].map(id=>({id,speed:input.speed}))},{runs:0,batters:[{id:10,position:'RF',arm:input.arm}]},{defenderId:10,defenderPosition:'RF',exitVelocity:input.ev,launchAngle:input.angle,sprayAngle:input.spray},input.bases.map(id=>id==null?null:{id,pitcherId:99}),input.outs,()=>input.roll,input.walkoff))`));
}
const deep=plan({speed:100,arm:20,roll:.99});
assert.deepEqual(deep.runners.map(x=>x.from),[3,2,1],'all three bases can advance on a deep fly');
assert.deepEqual(deep.afterBases.map(x=>x?.id??null),[null,1,2]);assert.equal(deep.scoringRunners[0].id,3);
for(const row of deep.runners)assert.ok(row.start>deep.catchAt,'leave only after catch');
assert.equal(plan({outs:2}).runners.length,0,'catch is third out: no tag-up');
assert.equal(plan({angle:15,ev:65}).runners.length,0,'shallow catch: hold');
assert.equal(plan({speed:20,arm:100}).runners.length,0,'slow runners respect strong arm');
assert.ok(plan({speed:100,arm:20}).runners.length>plan({speed:30,arm:100}).runners.length);
let caught;
for(let speed=30;speed<=100&&!caught;speed+=5)for(let arm=20;arm<=100&&!caught;arm+=5)for(const spray of [-35,0,35]){const p=plan({speed,arm,spray,roll:.99,outs:1});if(p.outs.length)caught=p;}
assert.ok(caught,'competitive advances can be thrown out');assert.equal(caught.outs.length,1);
assert.ok(caught.throws[0].receive<caught.runners.find(x=>x.out).end,'tag follows throw receipt');
// The recorded plan is the common clock for runners, catch, throw and receiving defender.
for(const p of [deep,caught]){
 const runs=p.scoringRunners.length,ball={ground:false,exitVelocity:115,launchAngle:35,sprayAngle:35,defenderPosition:p.fielder,catchPoint:p.catchPoint};
 const event={batterId:9,outcome:runs?'희생플라이':'뜬공 아웃',outsBefore:p===caught?1:0,outsAfter:(p===caught?1:0)+1+p.outs.length,bases:[1,2,3],afterBases:p.afterBases.map(x=>x?.id??null),runs,runnerOuts:p.outs,tagUpPlay:p,battedBall:ball};c.event=event;
 const replay=JSON.parse(run(`JSON.stringify((()=>{const moves=beBroadcastRunnerMoves(event).filter(x=>x.from!==x.to),timing=beBroadcastPlayTiming(event,moves),defense=beBroadcastDefense(event);return {moves,timing,defense,throws:beBroadcastThrowSegments(defense,timing.fieldDuration,new Map([['RF',100]]))};})())`));
 assert.equal(replay.defense.caught,true);
 assert.deepEqual(replay.defense.field,p.catchPoint);
 for(const row of p.runners){const i=replay.moves.findIndex(x=>x.id===row.id);assert.equal(replay.timing.runners[i].start,row.start*540);assert.ok(replay.timing.runners[i].start>replay.defense.fieldAt*replay.timing.fieldDuration);}
 for(const leg of p.throws){const segment=replay.throws.find(x=>x.receiver===leg.receiver);assert.equal(segment.end,leg.receive/p.timing.end,'do not overwrite saved arm timing');const cover=replay.defense.moves.find(x=>x.position===leg.receiver);assert.deepEqual(cover.points.at(-1),JSON.parse(run(`JSON.stringify(beBroadcastBasePoint(${leg.to}))`)));assert.ok(cover.times.at(-1)<segment.start);}
}
console.log('PASS tag-ups from all bases, catch-before-start, speed/arm/depth, tag outs and exact saved replay timing');
// Time plays: a tag third out does not cancel an earlier run, and does cancel a later one.
const races=JSON.parse(run(`JSON.stringify((()=>{const found={};for(const spray of [-35,0,35])for(let ev=65;ev<=115;ev+=5)for(let speed=30;speed<=100;speed+=5)for(let arm=30;arm<=100;arm+=5){const batting={runs:0,batters:[{id:2,speed},{id:3,speed:100}]},fielding={runs:0,batters:[{id:10,position:'RF',arm}]},ball={defenderId:10,defenderPosition:'RF',exitVelocity:ev,launchAngle:35,sprayAngle:spray};for(const leadSpeed of [30,100]){batting.batters[1].speed=leadSpeed;const p=beTagUpPlan(batting,fielding,ball,[null,{id:2},{id:3}],1,()=>.99);if(p.outs.some(x=>x.id===2)&&p.runners.some(x=>x.id===3)){if(p.scoringRunners.length)found.before=p;else if(p.noRunRunners.length)found.after=p;}if(found.before&&found.after)return found;}}return found;})())`));
assert.ok(races.before&&races.after,'both third-out time-play orderings exercised');
assert.ok(races.before.runners.find(x=>x.id===3).end<races.before.runners.find(x=>x.id===2).end);assert.equal(races.before.scoringRunners[0].id,3);
assert.equal(races.after.scoringRunners.length,0);assert.ok(races.after.noRunRunners.includes(3));
console.log('PASS home arrival before/after a tag third out respects time-play scoring');
