const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
run(`state=world(0);state.seasonStartDate='2027-01-01';state.day=8;window.beServerGameMode=true;delete state.beWatchedCompletedDay;
state.clubNotices=[];state.clubTransactionArchive={};state.gameResults=[];
const notice=(id,kind,day,extra={})=>({id,kind,day,year:2027,title:id,body:'저장된 본문',teams:[0],players:[],...extra});
for(const [kind,category] of [['KPBL 정책','office'],['트레이드','transfer'],['감독 교체','club'],['국가대표 기사','national'],['대기록','club'],['전략분석 보고','club'],['1군 콜업','club']]){
 state.clubNotices.push(notice('공개-'+kind,kind,7),notice('미공개-'+kind,kind,8));
}
state.clubTransactionArchive[2027]=[notice('미공개-보관함','FA 계약',8),notice('공개-보관함','FA 계약',6)];
state.clubNotices.push(notice('공개-협상','FA 협상',7,{players:[123]}),notice('미공개-계약','FA 계약',8,{players:[123]}));
const game=day=>({year:2027,day,away:0,home:1,awayRuns:day===8?27:3,homeRuns:day===8?19:2,awayInnings:[3],homeInnings:[2],awayBatters:[],homeBatters:[],awayPitchers:[],homePitchers:[],broadcastEvents:[]});
state.gameResults=[game(6),game(7),game(8),game(9)];window.beNewsDay=8;
state.springCamps={2027:{games:[{...game(7),date:'2027-01-07'},{...game(8),date:'2027-01-08'}]}};
state.nationalTeamResults={'2027-WBC':{year:2027,event:'WBC',matchResults:[{...game(8),date:'2027-01-08',opponent:'JP'}]}};
state.postseasons={2027:{games:[game(8)]}};
const original=JSON.stringify(state);`);
assert.equal(run('seasonDate(beDisplayDay()).getDay()'),4,'header is Thursday while engine cursor is Friday');
for(const category of ['office','game','transfer','club','national']){
 run(`window.beNewsCategory='${category}'`);const html=run('newsHub()');assert.doesNotMatch(html,/미공개-|data-game-article-day="[89]"/,'no future headlines in '+category);
 if(category==='game')assert.match(html,/data-game-article-day="7"/);
 if(category==='transfer')assert.match(html,/공개-협상/,'future signing cannot hide an already published negotiation');
}
for(const panel of ['baseballNewsPanel()','recentScoreboards()','homeTransactionNewsPanel()','homeReportsPanel()','homeOfficeNewsPanel()','allClubsLeagueNews()','mySeasonTransactionPanel()','clubNewsPanel()','beTodayGamesPanel()','beInternationalTodayPanel()']){
 const html=run(panel);assert.doesNotMatch(html,/미공개-|27 : 19|data-game-(?:article-)?day="[89]"/,'no future details in '+panel);
}
assert.equal(run('beExhibitionRecords().length'),1,'future exhibition result excluded without changing original indexes');
assert.equal(run('beExhibitionRecords()[0].index'),0);
for(const expression of ["bePublicRecordAvailable({year:2028,day:1})","bePublicRecordAvailable({year:2027,day:1,date:'2027-01-08'})"]){assert.equal(run(expression),false)}
assert.equal(run('bePublicRecordAvailable({year:2026,day:365})'),true,'prior-season archive is available');
// These entry points must reject future records before touching any modal DOM.
for(const call of ["openGameArticle(8,0)","beOpenGameReplay(8,0)","openClubNotice('미공개-트레이드')","openBaseballNewsArticle('미공개-국가대표 기사')","openKpblArticle(state.clubNotices.find(n=>n.id==='미공개-KPBL 정책'))","openRosterNews('roster:2027:8:0')","beOpenPostseasonArticle(8,0)","beOpenInternationalGameArticle('2027-WBC',0)","beOpenInternationalReplay('2027-WBC',0)","beOpenExhibitionArticle('camp',2027,1)","beOpenFrontReport('finance','미공개-전략분석 보고')","beOpenClubAnalysisReport(0,'미공개-전략분석 보고')"]){assert.doesNotThrow(()=>run(call),call)}
assert.doesNotThrow(()=>run("beOpenInternationalGameArticle('missing',0)"));
assert.equal(run('JSON.stringify(state)'),run('original'),'publication filtering never removes or rewrites saved results and notices');
run('state.beWatchedCompletedDay=8;window.beNewsCategory="game"');assert.match(run('newsHub()'),/data-game-article-day="8"/);assert.doesNotMatch(run('newsHub()'),/data-game-article-day="9"/);
run('window.beNewsCategory="office"');assert.match(run('newsHub()'),/미공개-KPBL 정책/,'same-day news is released when Friday is displayed');
run('window.beServerGameMode=false;state.day=7');assert.equal(run('bePublicRecordAvailable({day:8})'),false,'local games share the displayed-day cutoff');
console.log('PASS Thursday/Friday publication boundary across five news categories, home feeds, archived transfers, direct article/replay routes, international/exhibition dates, release and save preservation');
