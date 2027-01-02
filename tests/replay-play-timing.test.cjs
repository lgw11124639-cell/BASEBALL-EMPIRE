const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
run(`const buntEvent={batterId:9,bases:[1,null,null],afterBases:[null,1,null],outcome:'희생번트',outsBefore:0,outsAfter:1,battedBall:{sprayAngle:20,launchAngle:3,defenderPosition:'SS'},runnerSpeeds:{9:40,1:90}};const beforeBunt=JSON.stringify(buntEvent);const buntMoves=beBroadcastRunnerMoves(buntEvent);const buntDefense=beBroadcastDefense(buntEvent);const buntTiming=beBroadcastPlayTiming(buntEvent,buntMoves);`);
assert.equal(run('buntMoves.find(m=>m.id===9).to'),1);assert.equal(run('buntMoves.find(m=>m.id===9).out'),true);
assert.equal(run('buntDefense.position'),'P');assert.equal(run("buntDefense.transfers[0].receiver"),'1B');assert.ok(run('beBroadcastBallPath(buntEvent.battedBall,buntEvent.outcome).y>400'));
assert.ok(run('buntTiming.runners[buntMoves.findIndex(m=>m.id===9)].end>buntTiming.fieldDuration*buntDefense.transfers[0].end'),'bunt first baseman receives before recorded batter out');
assert.equal(run('JSON.stringify(buntEvent)'),run('beforeBunt'));
run(`const doubleEvent={outcome:'2루타',outsBefore:0,outsAfter:0,batterId:9,bases:[null,null,1],afterBases:[null,9,null],runs:1,runnerSpeeds:{9:90,1:40},battedBall:{sprayAngle:20,launchAngle:20,defenderPosition:'RF'}};const doubleMoves=beBroadcastRunnerMoves(doubleEvent);const timingDouble=beBroadcastPlayTiming(doubleEvent,doubleMoves);`);
assert.ok(run('timingDouble.fieldDuration>=timingDouble.runners[0].end'),'field play does not finish before double runner');
assert.equal(run("beBroadcastDefense(doubleEvent).transfers[0].receiver"),'2B','uncontested early score starts with cutoff');
assert.equal(run("beBroadcastDefense({...doubleEvent,bases:[1,null,null],runnerSpeeds:{9:90,1:30}}).transfers.at(-1).receiver"),'C','close scoring play shows home relay and receiver');
assert.ok(run("beBroadcastPlayTiming({outcome:'안타',runnerSpeeds:{9:90}},[{id:9,from:0,to:1}]).runners[0].end<beBroadcastPlayTiming({outcome:'안타',runnerSpeeds:{9:30}},[{id:9,from:0,to:1}]).runners[0].end"));
assert.equal(run("(beBroadcastBallPath({sprayAngle:20,launchAngle:3},'땅볼 아웃').path.match(/Q/g)||[]).length"),1);
console.log('PASS bunt runner and charging pickup, ground drop/hops/roll, speed-dependent running and shared defense/runner clock');

run(`const closePlay={...doubleEvent,bases:[1,null,null],runnerSpeeds:{9:90,1:30}};
 const closeMoves=beBroadcastRunnerMoves(closePlay).filter(m=>m.from!==m.to||m.lead);
 const closeClock=beBroadcastPlayTiming(closePlay,closeMoves),closeDefense=beBroadcastDefense(closePlay);
 const plateTime=closeClock.runners[closeMoves.findIndex(m=>m.to===4)].end;
`);
for(const arm of [20,60,100]){
 const arrival=run(`beBroadcastThrowSegments(closeDefense,closeClock.fieldDuration,new Map([['RF',${arm}],['2B',${arm}]])).at(-1).end*closeClock.fieldDuration`);
 assert.ok(arrival>run('plateTime'),'a safe hit must beat the unrecorded throw home');
}
assert.match(run("beBroadcastRunnerVerdict({id:1,to:4},{tagUpPlay:{runners:[{id:1,end:4}],throws:[{to:4,receive:3.95,tag:4.1}]}}).label"),/태그 지연/);
assert.equal(run('beReplayLift(2,.5)'),3*9.81/2);
run(`const arc=beReplayFlight({launchAngle:35,exitVelocity:90},{ground:false},[360,230],2160);
 const slowChase=beBroadcastPlayTiming(closePlay,closeMoves,new Map(),new Map([['RF',{speed:20,fielding:20}]]));
 const quickChase=beBroadcastPlayTiming(closePlay,closeMoves,new Map(),new Map([['RF',{speed:100,fielding:100}]]));`);
assert.equal(run('arc.point(1).y'),230);
assert.ok(run('slowChase.fieldDuration*slowChase.fieldAt>quickChase.fieldDuration*quickChase.fieldAt'));
assert.ok(run('beReplayFielderMotion({fielding:90}).reaction<beReplayFielderMotion({fielding:30}).reaction'));
assert.ok(run('Array.from({length:100},(_,i)=>beReplayRunFraction((i+1)/100)-beReplayRunFraction(i/100)).every(step=>step>=0&&step<.012)'));
console.log('PASS safe home arrival, late tags, gravity, reaction, running speed and continuous motion');
