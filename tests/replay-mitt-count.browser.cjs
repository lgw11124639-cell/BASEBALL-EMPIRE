// Real saved international game through production replay markup and actors.
// Local, in-memory fixture only; never opens cloud saves or writes remote data.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),vm=require('node:vm');
const {chromium}=require('playwright'),context=require('./helpers/game-context.cjs')();
vm.runInContext(`state=world(0);state.day=100;state.gameResults=[];
 const browserRoster=state.players.filter(p=>p.teamId===0&&!p.foreignPlayer&&!p.retired&&p.level==='1군');
 const browserGame={round:'조별리그',date:'2027-04-10',...internationalOpeningGame(2027,'올림픽',browserRoster,'JP',1)};
 const firstPlate=browserGame.broadcastEvents.find(e=>e.eventType!=='baserunning');const sample=firstPlate.pitchSequence[0];firstPlate.pitchSequence=[{...sample,number:1,velocity:140,call:'볼',ballsAfter:1,strikesAfter:0},{...sample,number:2,velocity:160,call:'루킹 스트라이크',ballsAfter:1,strikesAfter:1},{...sample,number:3,velocity:150,call:'인플레이',ballsAfter:1,strikesAfter:1}];firstPlate.outcome='안타';firstPlate.outsAfter=firstPlate.outsBefore;firstPlate.hitDelta=1;firstPlate.afterBases=[firstPlate.batterId,null,null];firstPlate.battedBall={launchAngle:14,sprayAngle:10,exitVelocity:105,defenderPosition:'CF',ground:false};firstPlate.defensivePlan={version:1,id:'outfield-deep',key:'outfield-deep:우타',label:'외야 깊은 수비',reason:'장타 대비',managerStyle:'육성형',offsets:{CF:[0,-20]}};
 state.nationalTeamResults={'2027-올림픽':{year:2027,event:'올림픽',matchResults:[browserGame],otherMatches:[]}};
`,context);
const saved=vm.runInContext('JSON.stringify(state)',context),source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const harness=source.slice(0,source.lastIndexOf('(async()=>')).replace(/^import .*;\s*$/gm,'')+`
state=JSON.parse(${JSON.stringify(saved)});state.year=2027;window.beNationalYear=2027;window.beNationalEvent='올림픽';
window.fixture={open(route){route==='career'?beOpenNationalReplay(0):beOpenInternationalReplay('2027-올림픽',0)},close(){beCloseGameReplay()},snapshot(){return JSON.stringify(state)},expected(){const g=state.nationalTeamResults['2027-올림픽'].matchResults[0],e=g.broadcastEvents.find(x=>x.eventType!=='baserunning'),p=beReplayZoneProfile({id:e.batterId,name:e.batter},[g],2027);return {name:e.batter,ab:p.total,card:beReplayFinalRecordCard(g),pitcher:e.pitcher};}};
document.querySelector('#app').innerHTML='<main>국제대회 저장 기록 검증</main>';window.dispatchEvent(new Event('be-app-ready'));
`;
const root=path.resolve(__dirname,'..'),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.json':'application/json','.svg':'image/svg+xml','.wav':'audio/wav'};
const server=http.createServer((request,response)=>{
 const name=new URL(request.url,'http://localhost').pathname.slice(1)||'index.html';
 if(name==='app.js'){response.setHeader('Content-Type','text/javascript');return response.end(harness);}
 if(name==='update.js'){response.setHeader('Content-Type','text/javascript');return response.end('');}
 const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)){response.writeHead(404);return response.end();}
 try{response.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');response.end(fs.readFileSync(file));}catch{response.writeHead(404);response.end();}
});
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:950},serviceWorkers:'block',reducedMotion:'no-preference'}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.clock.install();await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.fixture);await page.evaluate(()=>fixture.open('calendar'));
  await page.waitForFunction(()=>!document.querySelector('#be-replay-next').disabled&&document.querySelector('.be-stadium')?.dataset.batterRegistered==='true');
  assert.equal(await page.locator('.be-stadium').getAttribute('data-flight'),null,'preview does not secretly pitch or judge');
  const count=()=>page.locator('#be-count-lamps').getAttribute('aria-label');
  await page.locator('#be-replay-sound').uncheck();await page.clock.pauseAt(await page.evaluate(()=>Date.now()+100));await page.evaluate(()=>{window.pitchClockTrace={};const stadium=document.querySelector('.be-stadium');new MutationObserver(()=>{const key=document.querySelector('#be-duel-seen').textContent;if(!/^[12]$/.test(key))return;const row=window.pitchClockTrace[key]??={};if(document.querySelector('.be-motion-pitcher').dataset.ballReleased==='true'&&row.release==null)row.release=performance.now();if(stadium.dataset.pitchArrived==='true'&&row.arrival==null)row.arrival=performance.now();}).observe(stadium,{subtree:true,attributes:true,attributeFilter:['data-ball-released','data-pitch-arrived']})});await page.locator('#be-replay-next').dispatchEvent('click');await page.clock.runFor(100);
  assert.doesNotMatch(await page.locator('#be-manager-call').innerText(),/육성형|분석형|승부형|안정형|공격형/);
  for(let i=0;i<40&&(await page.locator('.be-stadium').getAttribute('data-flight'))!=='pitch';i++)await page.clock.runFor(100);
  assert.equal(await page.locator('.be-stadium').getAttribute('data-flight'),'pitch');assert.equal(await page.locator('#be-pitch-records strong').count(),0,'lower pitch records must not reveal the call before arrival');assert.equal(await count(),'0볼 0스트라이크 0아웃');
  await page.clock.runFor(600);assert.equal(await count(),'0볼 0스트라이크 0아웃','windup preserves previous count');
  await page.locator('#be-replay-auto').dispatchEvent('click');await page.clock.runFor(2000);assert.equal(await count(),'0볼 0스트라이크 0아웃','paused pitch cannot advance count');
  await page.locator('#be-replay-next').dispatchEvent('click');await page.clock.runFor(300);assert.equal(await count(),'0볼 0스트라이크 0아웃','ball still in flight');
  await page.clock.runFor(400);assert.equal(await count(),'1볼 0스트라이크 0아웃','ball judgement is committed at mitt arrival');assert.equal(await page.locator('.be-stadium').getAttribute('data-pitch-arrived'),'true');assert.equal(await page.locator('#be-pitch-records strong').first().innerText(),'볼');
  for(let i=0;i<40&&(await page.locator('#be-duel-seen').innerText())!=='2';i++)await page.clock.runFor(100);
  assert.equal(await page.locator('#be-duel-seen').innerText(),'2');assert.equal(await count(),'1볼 0스트라이크 0아웃','next pitch starts from previous count');
  await page.clock.runFor(600);assert.equal(await count(),'1볼 0스트라이크 0아웃');await page.clock.runFor(550);assert.equal(await count(),'1볼 1스트라이크 0아웃','strike judgement also waits for arrival');
  const measured=await page.evaluate(()=>Object.values(window.pitchClockTrace).map(x=>x.arrival-x.release));assert.equal(measured.length,2);assert.ok(Math.abs(measured[0]-60120/140)<34);assert.ok(Math.abs(measured[1]-60120/160)<34);assert.ok(measured[0]>measured[1],'higher velocity reaches the mitt sooner');assert.ok(await page.evaluate(()=>pitchClockTrace['2'].release-pitchClockTrace['1'].release)<1550,'automatic replay continues immediately after the completed delivery');for(let i=0;i<40&&(await page.locator('#be-duel-seen').innerText())!=='3';i++)await page.clock.runFor(100);
  assert.equal(await page.locator('#be-duel-seen').innerText(),'3');assert.doesNotMatch(await page.locator('#be-pitch-records').innerText(),/타격|안타/);assert.equal(await page.locator('#be-stadium-result').innerText(),'투구 중');
  await page.clock.runFor(850);assert.doesNotMatch(await page.locator('#be-pitch-records').innerText(),/타격|안타/);
  await page.clock.runFor(400);assert.equal(await page.locator('#be-pitch-records strong').first().innerText(),'타격');assert.doesNotMatch(await page.locator('.be-replay-event-badge').allTextContents().then(x=>x.join(' ')),/안타/,'contact does not disclose the field result');
  for(let i=0;i<20&&(await page.locator('.be-stadium').getAttribute('data-flight'))!=='batted';i++)await page.clock.runFor(50);
  assert.equal(await page.locator('#be-stadium-result').innerText(),'타구 처리 중','field outcome stays hidden during ball flight');
  assert.deepEqual(errors,[]);await page.evaluate(()=>fixture.close());await page.close();console.log('PASS mitt-arrival balls/strikes, preview, pause/resume and manager label at '+width+'px '+JSON.stringify({flightMs:measured}));
 }}finally{await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
