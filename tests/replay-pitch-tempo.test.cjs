const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),r=s=>vm.runInContext(s,c);
for(const v of [70,100,110,130,145,160,175,200])assert.ok(Math.abs(r(`beBroadcastPitchDuration(${v})`)*v-60120)<1e-7,'recorded velocity sets inverse release-to-mitt duration');
assert.ok(r('beBroadcastPitchDuration(160)<beBroadcastPitchDuration(140)'));for(const input of ['undefined','null','NaN','Infinity','0','-5'])assert.equal(r(`beBroadcastPitchDuration(${input})`),r('beBroadcastPitchDuration(145)'));
assert.equal(r('beBroadcastPitcherPhase(0)'),0);assert.equal(r('beBroadcastPitcherPhase(760)'),3);assert.equal(r('beBroadcastPitcherPhase(1140)'),4);assert.equal(r('beBroadcastPitcherPhase(10000)'),4);
let previous=-1;for(let t=0;t<1500;t+=10){const p=r(`beBroadcastPitcherPhase(${t})`);assert.ok(p>=previous&&p<=4);previous=p;}
const point=(type,t=.65,hand='우투',scale=1)=>JSON.parse(r(`JSON.stringify(beBroadcastPitchPoint({type:${JSON.stringify(type)},throwHand:${JSON.stringify(hand)},releaseX:125,releaseY:300,projectionScale:${scale}},470,250,420,210,${t}))`));
const base=point('직구');assert.ok(base.y-point('커브').y>23);assert.ok(base.y-point('포크볼').y>40);assert.ok(point('스위퍼').x-base.x>27);assert.ok(point('스위퍼').x>point('슬라이더').x);
for(const type of ['커브','포크볼','슬라이더','스위퍼','너클볼']){assert.deepEqual(point(type,0),{x:125,y:300});assert.deepEqual(point(type,1),{x:470,y:250});}
assert.ok(Math.abs((point('스위퍼').x-base.x)+(point('스위퍼',.65,'좌투').x-base.x))<1e-8,'break follows actual throwing hand');assert.ok(Math.abs((point('직구',.65,'우투',.4).y-point('포크볼',.65,'우투',.4).y)/(base.y-point('포크볼').y)-.4)<1e-8);
console.log('PASS faster continuous delivery, inverse-velocity flight, stronger distinct breaks, mirrored hands, perspective and exact recorded endpoints');
