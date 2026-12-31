const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
assert.equal(run("beForeignNameKorean('Dvorak Jakub Jakub')"),'야쿠프 드보르자크');
assert.equal(run("beForeignNameKorean('Novak Petr Tomas Petr')"),'페트르 토마시 노바크');
assert.equal(run("beForeignNameKorean('De Jong Daan')"),'단 더 용');
assert.equal(run("beForeignNameKorean('Martin Wilson')"),'마틴 윌슨');
assert.equal(run("beForeignNameKorean('Chen Wei-Lun')"),'천 웨이룬');
assert.equal(run("beForeignNameKorean('BASEBALL EMPIRE LIVE REPLAY')"),'BASEBALL EMPIRE LIVE REPLAY');
run('state=world(0);state.nationalTeamResults={};state.internationalPlayerNames={};');
for(const country of ['CZ','JP','TW','CN','US','AU','DO','VE','MX','CA','IT','GB','NL','IL','NI','HK','TH','IN','PK','ID','SG']){
 c.country=country;const rows=JSON.parse(run('JSON.stringify(internationalOpponentRoster(2027,country))'));
 assert.equal(rows.length,24);assert.equal(new Set(rows.map(p=>p.name)).size,24,country);
 assert.ok(rows.every(p=>!/(\b[A-Za-z]+) \1\b/.test(p.name)),country+' has no repeated given-name fallback');
 for(const p of rows){c.name=p.name;assert.doesNotMatch(run('beForeignNameKorean(name)'),/[A-Za-z]/,'Korean display covers '+country+' '+p.name);}
}
run("var historical=internationalOpponentRoster(2027,'CZ');var ledgerBefore=JSON.stringify(state.internationalPlayerNames);var archive={id:historical[0].id,name:'Dvorak Jakub Jakub'};state.internationalPlayerNames[archive.id]=archive.name;var savedName=state.internationalPlayerNames[archive.id];beForeignNameKorean(archive.name);");
assert.equal(run('state.internationalPlayerNames[archive.id]'),run('savedName'),'normalizing display never rewrites stored identity');
assert.equal(run("internationalOpponentRoster(2027,'CZ')[0].name"),'Dvorak Jakub Jakub','existing roster ledger wins over expanded generation pools');
console.log('PASS country-specific complete rosters, Korean names including compound surnames, repeated legacy-name display and immutable historical identity');
