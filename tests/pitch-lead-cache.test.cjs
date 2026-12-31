const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),c=require('./helpers/game-context.cjs')();
vm.runInContext(fs.readFileSync(path.join(__dirname,'fixtures/pitch-lead-reference.js'),'utf8'),c);
vm.runInContext(`state=world(0);var originalState=JSON.stringify(state);var types=['직구','포심','커브','슬라이더','포크볼','체인지업','스위퍼'];var hands=['우타','좌타'],prefs=['바깥쪽','몸쪽',undefined];var matches=0;for(var i=0;i<30000;i++){var args=[i%1551,i%1207,hands[i%2],types[i%7],{preference:prefs[i%3]},{balls:i%4,strikes:Math.floor(i/4)%3,pitchIndex:i%12,previous:i%7?{leadTargetX:[32,50,68,42,58][i%5],leadTargetY:[32,50,68,76,85][Math.floor(i/5)%5],zoneX:i%100,zoneY:i%90}:undefined},{best:i%10-1}];if(JSON.stringify(bePitchLeadPlan(...args))!==JSON.stringify(bePitchLeadReference(...args)))throw Error('Pitch target mismatch '+i);matches++;}`,c);
assert.equal(vm.runInContext('matches',c),30000);
assert.equal(vm.runInContext('JSON.stringify(state)===originalState',c),true,'memoization cannot write game state');
assert.ok(vm.runInContext('bePitchLeadCandidates.size<=4096&&bePitchLeadSeeds.size<=1024',c),'all pure caches remain bounded after eviction');
console.log('PASS 30,000 pitch targets match the uncached current-coordinate reference across count, pitch, batter, command, sequence, best-zone and cache evictions; no game state writes');
