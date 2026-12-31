const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
run(`state=world(0);state.day=100;const p=state.players.find(p=>p.position==='P');p.wins=0;p.pitchingWins=99;p.pitchingLosses=88;p.saves=77;p.holds=66;state.gameResults=[{year:state.year,day:2,awayPitchers:[{id:p.id,name:p.name,innings:6,earnedRuns:2,win:true}]},{year:state.year,day:3,homePitchers:[{id:p.id,name:p.name,innings:1,earnedRuns:0,loss:true}]},{year:state.year,day:4,homePitchers:[{id:p.id,name:p.name,innings:1,earnedRuns:0,save:true}]},{year:state.year,day:5,homePitchers:[{id:p.id,name:p.name,innings:1/3,earnedRuns:0,hold:true}]},{year:state.year-1,day:2,homePitchers:[{id:p.id,name:p.name,innings:9,win:true}]}];const before=JSON.stringify(state);`);
assert.match(run('beFaSeasonSummary(p)'),/ERA 2.16 · 8.1이닝 · 1승 1패 · 1세이브 · 1홀드/);
assert.equal(run('JSON.stringify(state)'),run('before'));
run('state.gameResults=[]');assert.match(run('beFaSeasonSummary(p)'),/0.0이닝 · 0승 0패 · 0세이브 · 0홀드/);
console.log('PASS FA official season wins/losses/saves/holds, baseball innings, empty seasons and immutable record rendering');
