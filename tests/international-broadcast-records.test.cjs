const assert=require('node:assert/strict'),vm=require('node:vm');
const c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);

// Select a real pitch-by-pitch fixture whose first event is the single removed below.
// Country name pools can change player profiles without invalidating this regression.
run(`state=world(0);state.day=100;state.gameResults=[];
 const recordRoster=state.players.filter(p=>p.teamId===0&&!p.foreignPlayer&&!p.retired&&p.level==='1군');
 let recordGame;for(let seed=1;seed<=64&&!recordGame;seed++){const candidate=internationalOpeningGame(2027,'올림픽',recordRoster,'JP',seed);if(candidate.broadcastEvents[0]?.outcome==='안타')recordGame={round:'조별리그',date:'2027-04-10',...candidate};}if(!recordGame)throw Error('Single-first international fixture unavailable');
 state.nationalTeamResults={'2027-올림픽':{year:2027,event:'올림픽',matchResults:[recordGame],otherMatches:[]}};
 const recordBefore=JSON.stringify(recordGame);state=JSON.parse(JSON.stringify(state));state.year=2040;
 const savedRecord=state.nationalTeamResults['2027-올림픽'].matchResults[0];
 const broadcastRecord=beBroadcastInternationalGame(savedRecord,2027,state.players,'올림픽');
 const actualCard=beReplayFinalRecordCard(broadcastRecord);
`);
assert.equal(run('JSON.stringify(savedRecord)'),run('recordBefore'));
assert.equal(run('broadcastRecord.international'),true);
assert.equal(run('broadcastRecord.year'),2027);
assert.equal(run('broadcastRecord.competitionEvent'),'올림픽');
for(const side of ['away','home']){
 const starters=run(`savedRecord.${side}Batters.filter(p=>p.battingOrder&&!p.subIn)`);
 assert.equal(starters.length,9,'actual starting batting order is saved');
 assert.deepEqual(Array.from(starters,p=>p.battingOrder).sort((a,b)=>a-b),[1,2,3,4,5,6,7,8,9]);
 assert.ok(starters.every(p=>p.throwHand&&p.batHand&&p.position));
 assert.ok(run(`savedRecord.${side}Pitchers.every(p=>p.throwHand&&p.delivery)`));
}
const all=run('[...savedRecord.awayPitchers,...savedRecord.homePitchers]');
const row=(html,label)=>html.match(new RegExp('<span>'+label+'</span><strong>(.*?)</strong>'))?.[1];
for(const [label,key] of [['승리투수','win'],['패전투수','loss'],['세이브','save'],['홀드','hold']]){
 const expected=all.filter(p=>p[key]).map(p=>p.name).join(', ')||'없음';
 c.expectedDisplayName=expected;assert.equal(row(run('actualCard'),label),run('beForeignNameKorean(expectedDisplayName)'),'final card uses the saved '+key+' decision');
}
assert.doesNotMatch(run('actualCard'),/기록 없음|미기록/,'new actual games have complete final records');
assert.ok(run('internationalMatchDetails(savedRecord)').includes(run('actualCard')),'international article uses the same final card');

// International heatmaps must use the selected historical tournament, including
// opponent IDs absent from state.players, and exclude domestic/other tournaments.
run(`const recordBatter=savedRecord.broadcastEvents.find(e=>e.side==='away'&&e.eventType!=='baserunning'&&e.pitchSequence?.at(-1)?.zoneX>=18&&e.pitchSequence.at(-1).zoneX<82&&e.pitchSequence.at(-1).zoneY>=18&&e.pitchSequence.at(-1).zoneY<82&&!/볼넷|사구|희생/.test(e.outcome));
 const extraEvent={...recordBatter};state.gameResults=[{year:2040,broadcastEvents:[extraEvent]}];
 state.nationalTeamResults.other={year:2027,event:'WBC',matchResults:[{broadcastEvents:[extraEvent,extraEvent]}]};
 const recordScope=beReplayInternationalGames(broadcastRecord);
 const recordedProfile=beReplayZoneProfile({id:recordBatter.batterId,name:recordBatter.batter},recordScope,2027);
 const expectedZonePA=savedRecord.broadcastEvents.filter(e=>e.batterId===recordBatter.batterId&&e.pitchSequence?.at(-1)?.zoneX>=18&&e.pitchSequence.at(-1).zoneX<82&&e.pitchSequence.at(-1).zoneY>=18&&e.pitchSequence.at(-1).zoneY<82&&e.outcome&&e.outcome!=='주루 상황').length;
`);
assert.equal(run('recordScope.length'),1);
assert.ok(run('expectedZonePA')>0);
assert.equal(run('recordedProfile.zones.reduce((sum,z)=>sum+z.pa,0)'),run('expectedZonePA'));
assert.equal(run('beReplayZoneProfile({id:recordBatter.batterId}).zones.reduce((sum,z)=>sum+z.pa,0)'),1,'domestic cache remains separately scoped');
run(`const unscopedBroadcast=beBroadcastInternationalGame(savedRecord,2027,state.players);
 const unscopedGames=beReplayInternationalGames(unscopedBroadcast);
 const unscopedProfile=beReplayZoneProfile({id:recordBatter.batterId,name:recordBatter.batter},unscopedGames,2027);`);
assert.equal(run('unscopedBroadcast.competitionEvent'),'');
assert.equal(run('unscopedGames.length'),1,'a legacy game without an event must not gather all same-year tournaments');
assert.equal(run('unscopedGames[0]===unscopedBroadcast'),true,'the legacy fallback uses only the selected saved game');
assert.equal(run('unscopedProfile.zones.reduce((sum,z)=>sum+z.pa,0)'),run('expectedZonePA'));

// Both calendar/article and national-career replay routes retain the same data.
run(`const realOpenReplay=beOpenGameReplay;let capturedRecord;
 beOpenGameReplay=(day,away,game,teams)=>{capturedRecord={game,teams};};
 beOpenInternationalReplay('2027-올림픽',0);const calendarRecord=capturedRecord;
 window.beNationalYear=2027;window.beNationalEvent='올림픽';beOpenNationalReplay(0);const careerRecord=capturedRecord;
 beOpenGameReplay=realOpenReplay;
`);
assert.equal(run('beReplayFinalRecordCard(calendarRecord.game)'),run('actualCard'));
assert.equal(run('beReplayFinalRecordCard(careerRecord.game)'),run('actualCard'));
assert.equal(run('calendarRecord.game.competitionEvent'),'올림픽');
assert.equal(run('careerRecord.game.competitionEvent'),'올림픽');
assert.equal(run('JSON.stringify(calendarRecord.game.broadcastEvents)'),run('JSON.stringify(savedRecord.broadcastEvents)'));

// Old saves may lack awards or boxes. Display only recorded facts, never award
// the starter/last reliever from the score or turn a non-hit score into a hit.
run(`const oldRecord={recordVersion:2,homeRuns:1,awayRuns:0,homePitchers:[{id:1,name:'실제 승리'}],awayPitchers:[{id:2,name:'실제 패전'}]};
 const oldBefore=JSON.stringify(oldRecord);const oldCard=beReplayFinalRecordCard(oldRecord);
 const explicitRecord={...oldRecord,winPitcherId:1,lossPitcherId:2,savePitcherId:null,holdPitcherIds:[]};
 const explicitCard=beReplayFinalRecordCard(explicitRecord);
 const unresolvedRecord={...explicitRecord,savePitcherId:999,holdPitcherIds:[998]};
 const unresolvedCard=beReplayFinalRecordCard(unresolvedRecord);
 const errorRecord={...explicitRecord,broadcastEvents:[{side:'home',inning:9,batter:'타석 선수',outcome:'실책 출루',runs:1,score:1,errorDelta:1,rbiDelta:0}]};
 const incompleteRecord={...errorRecord,homeRuns:2};
 const eventHomer={...explicitRecord,broadcastEvents:[{side:'home',inning:1,batterId:7,batter:'저장 홈런',outcome:'홈런',runs:1,score:1,hitDelta:1,rbiDelta:1}]};
`);
for(const label of ['승리투수','패전투수','세이브','홀드','홈런'])assert.equal(row(run('oldCard'),label),'미기록');
assert.equal(run('JSON.stringify(oldRecord)'),run('oldBefore'));
assert.equal(row(run('explicitCard'),'승리투수'),'실제 승리');
assert.equal(row(run('explicitCard'),'세이브'),'없음');
assert.equal(row(run('explicitCard'),'홀드'),'없음');
assert.equal(run('beReplayPitchingDecision(explicitRecord,"save").recorded'),true,'an explicit null save ID records no save');
assert.equal(run('beReplayPitchingDecision(explicitRecord,"hold").recorded'),true,'an explicitly empty hold list records no holds');
assert.equal(row(run('unresolvedCard'),'세이브'),'미기록','an unresolved recorded save recipient is not evidence of no save');
assert.equal(row(run('unresolvedCard'),'홀드'),'미기록','an unresolved recorded hold recipient is not evidence of no hold');
assert.equal(run('beReplayPitchingDecision(unresolvedRecord,"save").recorded'),false);
assert.equal(run('beReplayPitchingDecision(unresolvedRecord,"hold").recorded'),false);
assert.match(row(run('beReplayFinalRecordCard(errorRecord)'),'결승 득점'),/실책 출루/);
assert.doesNotMatch(run('beReplayFinalRecordCard(errorRecord)'),/<span>결승타<\/span>/);
assert.equal(row(run('beReplayFinalRecordCard(incompleteRecord)'),'결승 득점'),'미기록');
assert.equal(row(run('beReplayFinalRecordCard(eventHomer)'),'홈런'),'저장 홈런 1개');
assert.match(row(run('beReplayFinalRecordCard(eventHomer)'),'결승타'),/저장 홈런/);
assert.equal(row(run('beReplayFinalRecordCard({...eventHomer,broadcastEvents:[{...eventHomer.broadcastEvents[0],outcome:"타격 완료"}]})'),'홈런'),'미기록','a generic scoring outcome cannot establish zero home runs');

// Metadata-only legacy recovery must leave saved statistics and identity intact.
run(`const legacyRecord=JSON.parse(JSON.stringify(savedRecord));for(const side of ['home','away'])for(const p of legacyRecord[side+'Batters'])delete p.battingOrder;
 const legacyBefore=JSON.stringify(legacyRecord),legacyBroadcast=beBroadcastInternationalGame(legacyRecord,2027,[],'올림픽');`);
assert.equal(run('JSON.stringify(legacyRecord)'),run('legacyBefore'));
assert.equal(run('legacyBroadcast.awayBatters.filter(p=>p.battingOrder).length'),9);
assert.equal(run('beReplayFinalRecordCard(legacyBroadcast)'),run('actualCard'));
run(`const partialLegacy=JSON.parse(JSON.stringify(legacyRecord));
 const initialSingle=partialLegacy.broadcastEvents.findIndex(e=>e.side==='away'&&e.eventType!=='baserunning');
 const missingSingleEvent=partialLegacy.broadcastEvents.splice(initialSingle,1)[0];
 const partialBroadcast=beBroadcastInternationalGame(partialLegacy,2027,[],'올림픽');
 const middleGap=JSON.parse(JSON.stringify(legacyRecord));const middleAwayPA=middleGap.broadcastEvents.map((e,i)=>({e,i})).filter(x=>x.e.side==='away'&&x.e.eventType!=='baserunning')[2];middleGap.broadcastEvents.splice(middleAwayPA.i,1);
 const middleGapBroadcast=beBroadcastInternationalGame(middleGap,2027,[],'올림픽');
 const legacyHomer={opponent:'JP',awayBatters:Array.from({length:9},(_,i)=>({id:i+1,name:'기록 타자'+(i+1)})),broadcastEvents:Array.from({length:9},(_,i)=>({side:'away',batterId:i+1,batter:'기록 타자'+(i+1),inning:i===0?1:Math.floor((i-1)/3)+1,outsBefore:i===0?0:(i-1)%3,outsAfter:i===0?0:(i-1)%3+1,bases:[null,null,null],afterBases:[null,null,null],score:1,runs:i===0?1:0,outcome:i===0?'홈런':'삼진'}))};
 const fullHomerBroadcast=beBroadcastInternationalGame(legacyHomer,2027,[],'올림픽');
 const missingHomer=JSON.parse(JSON.stringify(legacyHomer));missingHomer.broadcastEvents.shift();
 const missingHomerBroadcast=beBroadcastInternationalGame(missingHomer,2027,[],'올림픽');
 const unknownStart=JSON.parse(JSON.stringify(legacyRecord));for(const e of unknownStart.broadcastEvents)delete e.score;
 const unknownStartBroadcast=beBroadcastInternationalGame(unknownStart,2027,[],'올림픽');
 const explicitPartial=JSON.parse(JSON.stringify(savedRecord));explicitPartial.broadcastEvents.splice(initialSingle,1);
 const explicitPartialBroadcast=beBroadcastInternationalGame(explicitPartial,2027,[],'올림픽');`);
assert.equal(run('missingSingleEvent.outcome'),'안타','real international fixture begins with the single removed by this regression');
assert.equal(run('partialBroadcast.awayBatters.filter(p=>p.battingOrder).length'),0,'an omitted initial single must not shift the inferred lineup');
assert.equal(run('partialBroadcast.homeBatters.filter(p=>p.battingOrder).length'),9,'a complete opposing log remains usable');
assert.equal(run('middleGapBroadcast.awayBatters.filter(p=>p.battingOrder).length'),0,'a base/out/score gap inside the first nine PAs also leaves the order unknown');
assert.equal(run('fullHomerBroadcast.awayBatters.filter(p=>p.battingOrder).length'),9,'complete opening HR records have a zero starting score');
assert.equal(run('missingHomerBroadcast.awayBatters.filter(p=>p.battingOrder).length'),0,'the score gap identifies an omitted opening HR despite empty bases and zero outs');
assert.equal(run('unknownStartBroadcast.awayBatters.filter(p=>p.battingOrder).length'),0,'without score snapshots the log cannot prove its beginning');
assert.equal(run('JSON.stringify(explicitPartialBroadcast.awayBatters.map(p=>p.battingOrder))'),run('JSON.stringify(savedRecord.awayBatters.map(p=>p.battingOrder))'),'explicit recorded batting order remains authoritative');
console.log('PASS actual international boxes, JSON save round trip, both replay routes, scoped historical opponent heatmaps, final records and honest legacy gaps');
