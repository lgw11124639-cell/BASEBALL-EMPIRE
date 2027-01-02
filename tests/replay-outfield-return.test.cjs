const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
for(const [pos,angle]of [['LF',-35],['CF',0],['RF',35]]){
 c.input={pos,angle};run(`var e={outcome:'안타',batterId:90,bases:[null,null,null],afterBases:[90,null,null],outsBefore:0,outsAfter:0,runs:0,battedBall:{defenderPosition:input.pos,sprayAngle:input.angle,launchAngle:26,exitVelocity:95,ground:false}};var before=JSON.stringify(e),d=beBroadcastDefense(e),primary=d.moves.find(m=>m.position===d.position);`);
 const d=JSON.parse(run('JSON.stringify(d)'));assert.equal(d.position,pos);assert.deepEqual(d.transfers[0].from,d.field);assert.deepEqual(d.transfers.at(-1).to,Array.from(run('beBroadcastBasePoint(2)')));assert.equal(d.transfers.length,2);assert.notEqual(d.transfers[0].receiver,d.transfers[1].receiver);assert.ok(d.transfers[0].start>d.fieldAt);assert.ok(d.transfers[1].start>d.transfers[0].end);assert.equal(d.handling,'ground-pickup');assert.equal(d.caught,false);assert.deepEqual(Array.from(run('beBroadcastActorPoint(primary,d.fieldAt)')),d.field);assert.equal(run('JSON.stringify(e)'),run('before'));
}
run(`var triple={...e,outcome:'3루타',afterBases:[null,null,90]};`);assert.deepEqual(Array.from(run('beBroadcastDefense(triple).transfers.at(-1).to')),Array.from(run('beBroadcastBasePoint(3)')));
run(`var fly={...e,outcome:'뜬공 아웃',outsAfter:1,afterBases:[],battedBall:{...e.battedBall,catchPoint:[480,190]}};var flyPath=beBroadcastBallPath(fly.battedBall,fly.outcome),flyDefense=beBroadcastDefense(fly);`);assert.equal(run('flyDefense.caught'),true);assert.equal(run('flyDefense.handling'),'air-catch');assert.equal(run('flyPath.landing'),undefined);assert.equal(run('flyDefense.transfers.length'),2);assert.equal(run('beBroadcastOutMoment(fly,flyDefense)'),run('flyDefense.fieldAt'),'fly out stays at catch, never at return throw');assert.equal(run('beBroadcastDefense({...fly,outsBefore:2,outsAfter:3}).transfers.length'),0,'inning-ending catch does not fabricate a return play');
run(`var hitPath=beBroadcastBallPath({...fly.battedBall},'안타');`);assert.ok(run('hitPath.landing'));assert.ok(run('hitPath.airPath'));assert.equal(run('hitPath.pickup'),'ground','a saved catch point cannot make a hit look like an air catch');
run(`var tag={...fly,tagUpPlay:{version:1,catchAt:4,timing:{end:4.35},runners:[],throws:[]}};var tagClock=beBroadcastPlayTiming(tag,beBroadcastRunnerMoves(tag)),tagDefense=beBroadcastDefense(tag);`);assert.ok(run('tagClock.fieldDuration>4.35*BE_BROADCAST_PLAY_SCALE*1000'));assert.equal(run('tagClock.fieldAt*tagClock.fieldDuration'),run('4*BE_BROADCAST_PLAY_SCALE*1000'));assert.equal(run('tagDefense.transfers.length'),2);
console.log('PASS LF/CF/RF chase to pickup point, complete cutoff/base relay, role separation, immutable outcomes, ground-hit landing versus air catch, third out and saved catch timing');

// Check the rendered arm-speed schedule, not just the defense plan.
for(const [pos,angle] of [['LF',-35],['CF',0],['RF',35]]){
 for(const arm of [20,100])for(const outcome of ['안타','3루타','뜬공 아웃']){
  c.sample={pos,angle,arm,outcome};
  run(`var play={...(sample.outcome==='안타'?e:sample.outcome==='3루타'?triple:fly),
    battedBall:{...e.battedBall,defenderPosition:sample.pos,sprayAngle:sample.angle}};
    var snapshot=JSON.stringify(play),plan=beBroadcastDefense(play),
    ms=beBroadcastPlayTiming(play,beBroadcastRunnerMoves(play)).fieldDuration,
    legs=beBroadcastThrowSegments(plan,ms,new Map([[sample.pos,sample.arm]]));`);
  assert.ok(run('legs.length===2 && legs.every(l=>l.end>l.start && l.end<=1)'));
  assert.ok(run('legs[0].start>plan.fieldAt && (legs[0].start-plan.fieldAt)*ms<=80.001'));
  assert.ok(run('legs[1].start>legs[0].end && (legs[1].start-legs[0].end)*ms<=80.001'));
  assert.equal(run('JSON.stringify(play)'),run('snapshot'));
 }
}
const screen=point=>Array.from(run('beReplayScreenPoint('+JSON.stringify(point)+')'));
const home=screen([360,466]),second=screen([360,275]),center=screen([360,210]);
assert.ok(Math.abs((home[1]-120)/(home[1]-second[1])-2.79)<.1);
assert.ok(center[1]>120 && center[1]<second[1]);
assert.equal(screen([155,250])[0]+screen([565,250])[0],720);
console.log('PASS field proportions and immediate LF/CF/RF releases across arm speeds');

// Measure the projected pickup on both screen axes, using the diamond as scale.
for(const [pos,angle] of [['LF',-35],['CF',0],['RF',35]]){
 for(const kind of ['ground','fly']){
  const a=angle*Math.PI/180;
  c.shallow={...JSON.parse(run('JSON.stringify(e)')),outcome:kind==='ground'?'안타':'뜬공 아웃',outsAfter:kind==='ground'?0:1,
   battedBall:{defenderPosition:pos,sprayAngle:angle,ground:kind==='ground',launchAngle:kind==='ground'?3:55,
    ...(kind==='fly'?{catchPoint:[360+120*Math.sin(a),466-120*.72*Math.cos(a)]}:{})}};
  const original=JSON.stringify(c.shallow);
  const d=JSON.parse(run('JSON.stringify(beBroadcastDefense(shallow))'));
  assert.equal(d.position,pos);
  const [x,y]=screen(d.field);
  const meters=Math.hypot((x-360)*.11755/.56,(466-y)*.19206/.56);
  assert.ok(meters>=58 && y<second[1]-25, pos+' '+kind+' pickup too shallow: '+meters);
  assert.deepEqual(d.field,Array.from(run('beBroadcastActorPoint(beBroadcastDefense(shallow).moves[0],beBroadcastDefense(shallow).fieldAt)')));
  assert.equal(JSON.stringify(c.shallow),original);
 }
}
for(let angle=-45;angle<=45;angle++){
 const pos=angle<-15?'LF':angle>15?'RF':'CF';
 for(const outcome of ['안타','2루타','3루타','뜬공 아웃'])for(const launchAngle of [2,26]){
  c.probe={outcome,bases:[null,null,null],afterBases:[9,null,null],outsBefore:0,outsAfter:outcome.includes('아웃')?1:0,batterId:9,
   battedBall:{sprayAngle:angle,launchAngle,defenderPosition:pos,exitVelocity:92,ground:launchAngle===2&&outcome!=='뜬공 아웃'}};
  const [x,y]=run('beReplayScreenPoint(beBroadcastDefense(probe).field)');
  const wall=120+137*((x-360)/342)**2;
  assert.ok(y>=wall+9.99&&Math.abs(x-360)<=342&&y<second[1],angle+' '+outcome+' must stay on the outfield grass');
 }
}
console.log('PASS 728 fair-territory outfield pickups within the curved wall');
for(const sprayAngle of [-45,-42,0,42,45]){
 c.bunt={outcome:'번트 안타',battedBall:{bunt:true,buntResult:'hit',sprayAngle}};
 assert.equal(run('beBroadcastPickup(bunt).position'),'P','a bunt must never pull CF into the infield');
}
for(const base of [0,1,2,3,4]){
 const point=Array.from(run('beBroadcastBasePoint('+base+')'));
 const [x,y]=screen(point);
 assert.ok(Math.abs(x-(360+(point[0]-360)*.65))<.001&&Math.abs(y-(466+(point[1]-466)*.65))<.001);
}
console.log('PASS wide bunts stay with pitcher and every base aligns with the runner layer');
run(`var relay={transfers:[{screenFrom:[140,225],screenTo:[280,295],start:.3,end:.5},
 {screenFrom:[280,295],screenTo:[360,342],start:.55,end:.8}]};`);
for(const [t,x] of [[.28,140],[.3,140],[.4,210],[.5,280],[.52,280],[.55,280],[.675,320],[.8,360]]){
 assert.ok(Math.abs(run(`beReplayTransferPoint(relay,${t},3000).x`)-x)<1e-6);
}
assert.ok(run('beReplayTransferPoint(relay,.4,3000).lift>0'));
console.log('PASS first throw stays airborne until cutoff, then holds and travels to base');
