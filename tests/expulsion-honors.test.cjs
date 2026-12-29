const assert=require('node:assert/strict');
const vm=require('node:vm');
const context=require('./helpers/game-context.cjs')();
const run=source=>vm.runInContext(source,context);
run(`state=world(0);state.year=2040;state.day=30;state.seasonStartDate='2040-01-01';kpblOffice();
var subject=state.players[12],namesake=state.players[13];subject.careerId='honor-career';namesake.name=subject.name;
subject.allStarHistory=[{year:2038,selected:true,best:true,mvp:true,appeared:true}];
subject.community={awards:[{year:2038,title:'사회공헌상',playerId:subject.id,grounds:'지급 원본'}],contributions:[{year:2038,status:'지급 완료',verified:true,amount:100000,date:'2038-02-01',recipient:'후원 원본'}]};
state.awards={2038:[{playerId:subject.id,title:'정규시즌 MVP',value:'공식 원본',teamId:0},{playerId:namesake.id,title:'신인왕',value:'동명이인',teamId:0},{playerId:909090,careerId:subject.careerId,title:'홈런 1위',value:40,teamId:0},{name:subject.name,title:'이름만 일치',value:'연결 불가'},{playerId:subject.id,title:'과거 박탈',revoked:true,revokedYear:2039,revokedDay:1,revokedCaseId:'earlier',revokedReason:'이전 처분'}]};
state.history.hallOfFame=[{playerId:subject.id,teamId:0,year:2039},{playerId:namesake.id,teamId:0,year:2039}];
state.history.retiredNumbers=[{playerId:subject.id,teamId:0,year:2039,number:17}];
state.history.clubHallVotes=[{id:'pending-honor',playerId:subject.id,name:subject.name,teamId:0,year:2040,openedDate:'2040-01-01',status:'투표 중',score:100,clubYears:12,stats:{hits:2000,homeRuns:400,wins:0,saves:0,strikeouts:0},cast:0,yes:0,no:0,electorate:1000}];
state.leagueOffice.governance.communityAwards=structuredClone(subject.community.awards);
state.leagueOffice.governance.integrityAwards=[{id:'award-id',playerId:subject.id,reason:'신고 당시 공로'}];
state.leagueOffice.governance.communityAwardReviews={2038:{winnerId:subject.id,candidates:2}};
state.gameResults=[{year:2038,day:10,away:0,home:1,awayRuns:2,homeRuns:0,awayBatters:[{id:subject.id,name:subject.name,atBats:4,hits:3,homeRuns:1}],mvp:{id:subject.id,name:subject.name}}];
state.allStarGames={2038:{mvp:{id:subject.id,name:subject.name},awayRuns:2,homeRuns:0}};
state.postseasons={2038:{champion:0,finished:true,games:[{mvp:{playerId:subject.id,name:subject.name},awayRuns:1,homeRuns:0}]}};
state.history.seasons={2038:{players:[{id:subject.id,name:subject.name,hits:170,homeRuns:40,allStarHistory:[{year:2038,best:true}]}],awards:structuredClone(state.awards[2038]),hallOfFame:[{playerId:subject.id,year:2038}]}};
var untouchedFacts=JSON.stringify({boxes:state.gameResults[0].awayBatters,runs:[state.gameResults[0].awayRuns,state.gameResults[0].homeRuns],champion:state.postseasons[2038].champion,stats:[subject.hits,subject.homeRuns],contributions:subject.community.contributions});
var record={caseId:'expulsion-case',year:2040,day:30,reason:'프로 선수 자격 영구 박탈'};
`);
assert.equal(run('kpblRevokePlayerHonors(subject,record)'),true);
assert.equal(run('state.awards[2038].length'),5,'past titles stay in the archive without replacement');
assert.equal(run('state.awards[2038][0].revokedCaseId'),'expulsion-case');
assert.equal(run('state.awards[2038][0].revokedDay'),30);
assert.equal(run('state.awards[2038][1].revoked'),undefined,'same name never links a different player');
assert.equal(run('state.awards[2038][2].revoked'),true,'career identity links an independently archived honor');
assert.equal(run('state.awards[2038][3].revoked'),undefined,'name-only honors are not guessed');
assert.equal(run('state.awards[2038][4].revokedCaseId'),'earlier','earlier revocation provenance stays intact');
assert.equal(run('state.history.hallOfFame[1].revoked'),undefined,'teammate honors remain active');
for(const expression of [
 'subject.allStarHistory[0]','subject.community.awards[0]','state.history.hallOfFame[0]',
 'state.history.retiredNumbers[0]','state.history.clubHallVotes[0]',
 'state.leagueOffice.governance.communityAwards[0]','state.leagueOffice.governance.integrityAwards[0]',
 'state.leagueOffice.governance.communityAwardReviews[2038]',
 'state.allStarGames[2038].mvp',
 'state.history.seasons[2038].awards[0]','state.history.seasons[2038].hallOfFame[0]',
 'state.history.seasons[2038].players[0].allStarHistory[0]',
])assert.equal(run(expression+'.revoked'),true,expression);
assert.equal(run('state.gameResults[0].mvp.id'),run('subject.id'),'original game MVP remains identifiable');
assert.equal(run('state.gameResults[0].mvp.revoked'),undefined,'historical game objects need no archive hydration or mutation');
assert.equal(run(`JSON.stringify({boxes:state.gameResults[0].awayBatters,runs:[state.gameResults[0].awayRuns,state.gameResults[0].homeRuns],champion:state.postseasons[2038].champion,stats:[subject.hits,subject.homeRuns],contributions:subject.community.contributions})`),run('untouchedFacts'),'game facts, statistics, championship and paid charity receipts remain intact');
run('var revokedSnapshot=JSON.stringify(state)');
assert.equal(run('kpblRevokePlayerHonors(subject,{...record,day:31})'),false);
assert.equal(run('JSON.stringify(state)'),run('revokedSnapshot'),'repeated application is idempotent');
assert.match(run('playerAwardHistory(subject)'),/박탈/);
assert.match(run('playerCommunityPanel(subject)'),/사회공헌 포상<\/span><strong>0회/);
run('window.beHonorClub=0');
assert.match(run('historyHonorsPanel()'),/0<small>영구결번/);
assert.match(run('historyHonorsPanel()'),/1<small>명예의 전당/);
assert.match(run('historyHonorsPanel()'),/박탈/);
assert.doesNotMatch(run('clubHallVotePanel(0)'),/data-club-hall-vote/);
run('awardYear=2038;awardGroup="overall"');
assert.match(run('awardPanel()'),/박탈/);
run('subject.proExpelled=true;subject.proExpulsion=record;subject.level="1군";subject.retired=false;subject.draftPending=false;subject.contractSigned=true;subject.profile.injury.days=0;');
assert.equal(run('kpblCommunityEligible(subject)'),false);
assert.equal(run('gameMvp(state.gameResults[0]).revoked'),true,'game award status derives from permanent qualification without changing its original winner');
assert.doesNotMatch(run('playerHeaderHighlights(subject)'),/정규시즌 MVP/);
assert.equal(run('allStarCandidateData().some(row=>row.p.id===subject.id)'),false);
assert.equal(run('goldPositionEligible(subject,"투수")'),false);
assert.equal(run('rookieAwardEligible(subject)'),false);
assert.equal(run('awardCandidates(["정규시즌 MVP","all",p=>p.hits],[{...subject,games:20,atBats:50,hits:50},{...namesake,games:20,atBats:50,hits:20}]).some(p=>p.id===subject.id)'),false);
assert.equal(run('castClubHallFanVote("pending-honor","yes")'),false);
run('subject.retired=true;var club={years:new Set(Array.from({length:15},(_,i)=>2020+i)),hits:2500,homeRuns:400,wins:0,saves:0,strikeouts:0};');
assert.equal(run('retiredNumberQualification(subject,club,0,2040,2039,100)'),null);
run('var votesBefore=state.history.clubHallVotes.length;nominateClubHall(subject,{byTeam:new Map([["0",club]])},0,2040,100,2030);advanceClubHallVotes();');
assert.equal(run('state.history.clubHallVotes.length'),run('votesBefore'));
assert.equal(run('state.history.clubHallVotes[0].status'),'투표 중','original ballot fact is retained without new induction');
// A non-expelled retiree cannot qualify for Hall voting through revoked award points.
run(`state=world(0);state.year=2040;state.seasonStartDate='2040-01-01';state.day=1;var candidate=state.players[12];candidate.retired=true;candidate.level='은퇴';state.retiredPlayers=[{id:candidate.id,year:2035}];state.history.seasons={};for(var year=2027;year<=2032;year++)state.history.seasons[year]={year,players:[{id:candidate.id,teamId:0,games:100,hits:220,homeRuns:25}]};state.awards={2030:[{playerId:candidate.id,teamId:0,title:'MVP',revoked:true},{playerId:candidate.id,teamId:0,title:'MVP',revoked:true}]};honorRetiredPlayers(2040);`);
assert.equal(run('(state.history.clubHallVotes||[]).length'),0,'revoked trophies add no Hall qualification score');
console.log('PASS personal honor revocation, identity, idempotency, original facts, displays, counts and future eligibility');
run(`state=world(0);state.year=2040;state.day=30;state.seasonStartDate='2040-01-01';var expelled=state.players[12],runnerUp=state.players[13];expelled.proExpelled=true;expelled.proExpulsion={caseId:'national-expulsion',year:2040,day:30,reason:'영구제명'};state.nationalTeamResults={'2038-WBC':{year:2038,event:'WBC',finished:true,medals:{gold:'KR'},matchResults:[{opponent:'JP',homeRuns:4,awayRuns:0,homeBatters:[{id:expelled.id,name:expelled.name,hits:4,homeRuns:1,runsBattedIn:4},{id:runnerUp.id,name:runnerUp.name,hits:1,homeRuns:0,runsBattedIn:0}],homePitchers:[],awayBatters:[],awayPitchers:[],mvp:{playerId:expelled.id,name:expelled.name,country:'KR',reason:'당시 경기 원본'}}],otherMatches:[]}};var nationalGame=state.nationalTeamResults['2038-WBC'].matchResults[0],nationalBefore=JSON.stringify(nationalGame);`);
assert.equal(run('internationalMatchMvp(nationalGame).playerId'),run('expelled.id'));
assert.equal(run('internationalMatchMvp(nationalGame).revoked'),true);
assert.equal(run('nationalTournamentMvp(state.nationalTeamResults["2038-WBC"]).playerId'),run('expelled.id'),'tournament MVP original winner is retained without an arbitrary runner-up');
assert.equal(run('nationalTournamentMvp(state.nationalTeamResults["2038-WBC"]).revoked'),true);
assert.equal(run('nationalTournamentMvpTotal(expelled.id)'),0);
assert.equal(run('nationalGameMvpTotal(expelled.id)'),0);
assert.equal(run('JSON.stringify(nationalGame)'),run('nationalBefore'),'reading archived international MVP status does not rewrite game facts');
assert.equal(run('kpblHonorForDisplay({playerId:expelled.id,country:"JP",name:expelled.name}).revoked'),undefined,'foreign country identity cannot become a domestic award revocation');
console.log('PASS international MVP original winner, derived revocation and active totals');
run(`state=world(0);var lazySubject=state.players[12];state.awards={2039:[{playerId:lazySubject.id,title:'MVP'}]};Object.defineProperty(state,'gameResults',{get(){throw Error('historical game hydration');}});state.history.seasons={2039:{players:[]}};Object.defineProperty(state.history.seasons[2039],'games',{get(){throw Error('historical season game hydration');}});`);
assert.equal(run('kpblRevokePlayerHonors(lazySubject,{caseId:"lazy-expulsion",year:2040,day:1})'),true,'personal honor revocation never reads historical game archives');
console.log('PASS revocation skips historical game hydration');
run(`state=world(0);state.year=2040;state.day=30;var foreignPro=state.players[12];foreignPro.nationality='JP';foreignPro.foreignPlayer=true;foreignPro.proExpelled=true;foreignPro.proExpulsion={caseId:'foreign-expulsion',year:2040,day:30,reason:'영구제명'};`);
assert.equal(run('kpblHonorForDisplay({playerId:foreignPro.id,country:"JP",name:foreignPro.name}).revoked'),true,'an expelled foreign professional loses personal honors for the same national identity');
assert.equal(run('kpblHonorForDisplay({playerId:foreignPro.id,country:"US",name:foreignPro.name}).revoked'),undefined,'an unrelated foreign national with the same numeric ID stays untouched');
assert.equal(run('kpblHonorForDisplay({playerId:"KBO-"+foreignPro.id,country:"JP",name:foreignPro.name}).revoked'),true,'explicit KBO identity links the foreign professional');
assert.equal(run('kpblHonorForDisplay({playerId:-900,sourcePlayerId:foreignPro.id,country:"JP",name:foreignPro.name}).revoked'),true,'an explicit source ID links an independently recorded foreign honor');
run(`var exportedForeign={...foreignPro,id:'KBO-'+foreignPro.id,sourcePlayerId:foreignPro.id};state.international={overseasTransfers:[{id:foreignPro.id,player:exportedForeign}]};state.players=state.players.filter(p=>p!==foreignPro);`);
assert.equal(run('kpblHonorForDisplay({playerId:foreignPro.id,country:"JP",name:foreignPro.name}).revokedCaseId'),'foreign-expulsion','an exported foreign professional remains linked through the retained source identity');
run(`state=world(0);var domesticPro=state.players[20];domesticPro.nationality='KR';domesticPro.proExpelled=true;`);
assert.equal(run('kpblHonorForDisplay({playerId:domesticPro.id,country:"JP",name:domesticPro.name}).revoked'),undefined,'a domestic professional does not revoke an unrelated Japanese player sharing a bare numeric ID');
console.log('PASS foreign professional honor identity and cross-country numeric collision protection');
