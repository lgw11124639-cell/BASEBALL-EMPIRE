// Real saved international game through production replay markup and actors.
// Local, in-memory fixture only; never opens cloud saves or writes remote data.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),vm=require('node:vm');
const {chromium}=require('playwright'),context=require('./helpers/game-context.cjs')();
vm.runInContext(`state=world(0);state.day=100;state.gameResults=[];
 const browserRoster=state.players.filter(p=>p.teamId===0&&!p.foreignPlayer&&!p.retired&&p.level==='1군');
 const browserGame={round:'조별리그',date:'2027-04-10',...internationalOpeningGame(2027,'올림픽',browserRoster,'JP',1)};
 state.nationalTeamResults={'2027-올림픽':{year:2027,event:'올림픽',matchResults:[browserGame],otherMatches:[]}};
`,context);
const saved=vm.runInContext('JSON.stringify(state)',context),source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const harness=source.slice(0,source.lastIndexOf('(async()=>')).replace(/^import .*;\s*$/gm,'')+`
state=JSON.parse(${JSON.stringify(saved)});state.year=2027;window.beNationalYear=2027;window.beNationalEvent='올림픽';
window.fixture={archive(){state.year=2028;compactPastReplays()},open(route){route==='career'?beOpenNationalReplay(0):beOpenInternationalReplay('2027-올림픽',0)},close(){beCloseGameReplay()},snapshot(){return JSON.stringify(state)},expected(){const g=state.nationalTeamResults['2027-올림픽'].matchResults[0],e=g.broadcastEvents.find(x=>x.eventType!=='baserunning'),p=beReplayZoneProfile({id:e.batterId,name:e.batter},[g],2027);return {name:e.batter,ab:p.total,card:beReplayFinalRecordCard(g),pitcher:e.pitcher};}};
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
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:950},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));await page.clock.install();
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.fixture);
  const before=await page.evaluate(()=>fixture.snapshot()),expected=await page.evaluate(()=>fixture.expected());assert.ok(expected.ab>0);
  for(const route of ['calendar','career']){
   await page.evaluate(route=>fixture.open(route),route);
   await page.waitForFunction(()=>document.querySelector('.be-motion-pitcher canvas')?.dataset.ready==='true'&&document.querySelector('.be-stadium')?.dataset.batterRegistered==='true');
   await page.waitForFunction(()=>!document.querySelector('#be-replay-next').disabled);
   assert.equal(await page.locator('#be-replay-finish .be-final-record-card').evaluate(el=>el.outerHTML),expected.card);
   assert.match(await page.locator('.be-broadcast-zone-grid').getAttribute('aria-label'),/이번 대회/);
   assert.equal(await page.locator('.be-broadcast-zone-grid').evaluate(el=>[...el.children].reduce((sum,cell)=>sum+Number(cell.title.match(/ · (\d+)타수/)?.[1]||0),0)),expected.ab);
   assert.equal(await page.locator('#be-duel-batter').innerText(),expected.name);
   assert.match(await page.locator('#be-duel-order').innerText(),/^[1-9]번$/);
   assert.doesNotMatch(await page.locator('#be-duel-pitcher-style').innerText(),/미기록/);
   assert.doesNotMatch(await page.locator('#be-duel-batter-style').innerText(),/미기록/);
   assert.equal(await page.locator('.be-motion-pitcher canvas[data-ready="true"]').count(),1,'modern pitcher actor is still loaded');
   assert.equal(await page.locator('#be-replay-sound').isChecked(),true,'existing audio remains enabled by default');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(route==='calendar'){
    await page.locator('#be-replay-sound').uncheck();await page.locator('#be-replay-highlights').check();await page.locator('#be-replay-speed').selectOption('3');await page.locator('#be-replay-next').click();
    for(let step=0;step<20&&!(await page.locator('#be-replay-finish').isVisible());step++)await page.clock.runFor(15000);
    assert.equal(await page.locator('#be-replay-finish').isVisible(),true,'actual replay reaches the final record card');
    assert.doesNotMatch(await page.locator('#be-replay-finish .be-final-record-card').innerText(),/기록 없음|미기록/);
    await page.locator('#be-replay-finish').scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/international-broadcast-records-'+width+'.png'});
   }
   await page.evaluate(()=>fixture.close());assert.equal(await page.evaluate(()=>fixture.snapshot()),before,'watching preserves saved international and domestic statistics');
  }
  await page.evaluate(()=>fixture.archive());const archived=await page.evaluate(()=>fixture.snapshot());
  for(const route of ['calendar','career']){await page.evaluate(route=>fixture.open(route),route);await page.waitForSelector('#game-news-overlay');assert.equal(await page.locator('.be-stadium').count(),0,'past-season route does not create a replay');assert.match(await page.locator('#game-news-overlay').innerText(),/지난 시즌 경기는 다시보기 없이/);assert.equal(await page.locator('#game-news-overlay .be-final-record-card').evaluate(el=>el.outerHTML),expected.card,'record card survives compaction');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.locator('#close-game-news').click();assert.equal(await page.evaluate(()=>fixture.snapshot()),archived,'viewing an archived box does not mutate the save');}
  assert.deepEqual(errors,[]);await page.close();console.log('PASS international actual replay, final card, foreign-player tournament heatmap, live lineup metadata, modern actors/audio and immutable save at '+width+'px');
 }}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
