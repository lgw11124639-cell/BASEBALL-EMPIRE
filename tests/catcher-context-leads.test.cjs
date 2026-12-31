const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
run(`state=world(0);const pitcher=state.players.find(p=>p.position==='P'),batter=state.players.find(p=>p.position!=='P'),calling={skill:80,preference:'바깥쪽'},profile={best:4};`);
for(const hand of ['우타','좌타']){
 run(`playerBaseball(batter).batHand=${JSON.stringify(hand)}`);
 const out=run(`bePitchLeadTarget(pitcher,batter,'직구',calling,{balls:0,strikes:1,pitchIndex:1,runnerRead:1},profile)`);assert.equal(out.intent,'pitchout');assert.equal(out.x,hand==='우타'?106:-6);
 for(const type of ['직구','슬라이더','포크볼']){const plan=run(`bePitchLeadTarget(pitcher,batter,${JSON.stringify(type)},calling,{balls:0,strikes:2,pitchIndex:3},profile)`);assert.ok(plan.intent);assert.ok(plan.x<18||plan.x>82||plan.y<18||plan.y>82);assert.equal(run(`bePitchLeadTarget(pitcher,batter,${JSON.stringify(type)},calling,{balls:3,strikes:2,pitchIndex:3,runnerRead:1},profile).intent`),undefined);assert.equal(run(`bePitchLeadTarget(pitcher,batter,${JSON.stringify(type)},calling,{balls:0,strikes:2,pitchIndex:3,previous:{leadIntent:'chase-low'}},profile).intent`),undefined);}
}
assert.equal(run("bePitchLeadTarget(pitcher,batter,'직구',calling,{balls:0,strikes:1,pitchIndex:1,runnerRead:0},profile).intent"),undefined);
run(`const fast=structuredClone(batter),slow=structuredClone(batter);fast.profile.skills.speed=95;slow.profile.skills.speed=35;`);
assert.ok(run('beCatcherRunningRead(fast,batter,pitcher,0,0)>beCatcherRunningRead(slow,batter,pitcher,0,0)'));
for(const x of [-6,106]){const pos=run(`beReplayZoomPoint(beReplayZonePercent(${x}),50)`);assert.ok(pos[0]>5&&pos[0]<95,'pitchout mitt remains inside expanded plot');}
console.log('PASS handed pitchouts, two-strike chase targets, three-ball protection, alternating intent and contextual running reads');
// Real engine integration: the saved target is the actual count-consuming pitch.
run(`state=world(0);state.day=100;for(const p of state.players){ensureProfile(p);if(p.position!=='P'){p.profile.skills.speed=95;p.profile.skills.fielding=95;p.profile.skills.arm=95;}}simulateLeagueDay();var contextPitches=state.gameResults.flatMap(g=>(g.broadcastEvents||[]).flatMap(e=>e.pitchSequence||[]));`);
assert.ok(run("contextPitches.some(p=>p.leadIntent==='pitchout')"));assert.ok(run("contextPitches.some(p=>/^chase/.test(p.leadIntent||''))"));
assert.equal(run("contextPitches.filter(p=>p.leadIntent==='pitchout').every(p=>p.number>=2&&Number.isFinite(p.zoneX)&&Number.isFinite(p.zoneY)&&p.ballsAfter!=null&&p.strikesAfter!=null)"),true);
console.log('PASS actual simulated games persist pitchout/chase intent, command-dependent location and updated pitch counts');
for(const left of [false,true])for(const bat of ['우타','좌타']){const camera=run(`beBroadcastPlateCamera(1611,830,'fill',${left},${JSON.stringify(bat)})`),inside=run(`beBroadcastZoneX(${bat==='우타'?25:75},${left})`);assert.equal(Math.sign(inside-50),Math.sign((camera.min+camera.max)/2-camera.plateX),'inside target stays on the physical batter side after camera reflection');}
for(const t of [0,.2,.5,.8,1]){const a=run(`beBroadcastPitchPoint({type:'슬라이더',throwHand:'좌투',releaseX:580,releaseY:240},330,290,360,200,${t})`),b=run(`beBroadcastPitchPoint({type:'슬라이더',throwHand:'좌투',cameraMirror:true,releaseX:140,releaseY:240},390,290,360,200,${t})`);assert.ok(Math.abs(a.x+b.x-720)<1e-8);assert.ok(Math.abs(a.y-b.y)<1e-8);}
console.log('PASS all four camera/batter course directions and continuous mirrored pitch flight');
