const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
run(`state=world(0);state.year=2030;state.day=100;state.seasonStartDate='2030-01-01';var p=state.players.find(p=>p.teamId===0&&p.position==='P');ensureProfile(p);p.hits=44;p.inningsPitched=50;p.earnedRuns=12;var originalStats=JSON.stringify([p.hits,p.inningsPitched,p.earnedRuns]),originalSalary=p.salary;var incident={id:'final-expulsion',playerId:p.id,teamId:0,type:'fixing',scope:'domestic',status:'제명',permanent:true,remaining:0,decision:0,finalYear:2030,finalDay:100,year:2030,day:95,steps:[]};kpblOffice().cases=[incident];var beforeFinalDay=JSON.stringify(state);`);
assert.equal(run('kpblPermanentlyExpelled(p)'),false);assert.equal(run('kpblApplyExpulsions()'),0);assert.equal(run('JSON.stringify(state)'),run('beforeFinalDay'),'a final-day ruling does not rewrite eligibility or history early');
run('state.day=101');
for(const scope of ['regular','minor','postseason','international'])assert.equal(run(`kpblSuspended(p,${JSON.stringify(scope)})`),true,'permanent expulsion applies globally to '+scope);
assert.equal(run('kpblPermanentlyExpelled({id:"KBO-"+p.id})'),true,'a detached overseas alias cannot bypass the adjudicated identity');
assert.equal(run('kpblApplyExpulsions()'),1);assert.equal(run('p.proExpelled'),true);assert.equal(run('p.level'),'제명');assert.equal(run('p.contractSigned'),false);assert.equal(run('p.retired'),undefined);assert.equal(run('p.proExpulsion.previousLevel'),'1군');assert.equal(run('p.proExpulsion.caseId'),'final-expulsion');assert.equal(run('p.salary'),run('originalSalary'),'last recorded salary remains historical data, not a new payment');assert.equal(run('JSON.stringify([p.hits,p.inningsPitched,p.earnedRuns])'),run('originalStats'));
run('var appliedState=JSON.stringify(state)');assert.equal(run('kpblApplyExpulsions()'),0);assert.equal(run('JSON.stringify(state)'),run('appliedState'),'repeated catch-up does not duplicate revocations or change historical facts');
run(`kpblOffice().cases=[];state=JSON.parse(JSON.stringify(state));p=state.players.find(x=>x.proExpelled);`);
assert.equal(run('kpblPermanentlyExpelled({id:p.id})'),true);assert.equal(run('kpblPermanentlyExpelled({id:"KBO-"+p.id})'),true,'persisted identity remains ineligible after the case archive and cloud context change');assert.equal(run('managerPlan(p.teamId).first.some(x=>x.id===p.id)'),false);
run(`state=world(0);state.year=2030;state.day=101;state.seasonStartDate='2030-01-01';p=state.players[0];kpblOffice().cases=[{...incident,playerId:p.id}];kpblOffice().lastRun='2030:101';kpblGovernanceDay();`);
assert.equal(run('p.proExpelled'),true,'loading a day already processed by old code still applies the newly required expulsion migration');assert.equal(run('p.level'),'제명');
console.log('PASS effective-date global expulsion, persistent identity, idempotent qualification migration, historical stats and same-day save catch-up');
run(`state=world(0);state.year=2030;state.day=101;p=state.players[0];delete state.international;kpblOffice().cases=[];kpblPermanentlyExpelled(p);var emptyTransferIndex=kpblPersistedExpulsionIndexes.get(state);kpblPermanentlyExpelled(state.players[1]);`);
assert.equal(run('kpblPersistedExpulsionIndexes.get(state)===emptyTransferIndex'),true,'absence of overseas transfers must not rebuild the entire player index on every eligibility lookup');
for(const [year,day] of [[null,1],[2030,null],[2030,0],[0,1],['',1],[2030,'']]){
 run(`kpblOffice().cases=[{...incident,playerId:p.id,finalYear:${JSON.stringify(year)},finalDay:${JSON.stringify(day)}}]`);
 assert.equal(run('kpblPermanentlyExpelled(p)'),false,'incomplete adjudication dates cannot revoke eligibility');
 assert.equal(run('kpblCaseEffective(kpblOffice().cases[0],"international")'),false);
 assert.equal(run('kpblApplyExpulsions()'),0);
}
console.log('PASS stable absent-transfer eligibility index and invalid final-date protection');
