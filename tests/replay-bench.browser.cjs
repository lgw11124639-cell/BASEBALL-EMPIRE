// Exercise the production replay with a signed bench report and a headshot.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),vm=require('node:vm'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),c=require('./helpers/game-context.cjs')();
vm.runInContext(`state=world(0);state.day=100;scheduledPairs=()=>[[0,6]];simulateLeagueDay();

`,c);
const saved=vm.runInContext('JSON.stringify(state)',c),source=fs.readFileSync(path.join(root,'app.js'),'utf8');
const harness=source.slice(0,source.lastIndexOf('(async()=>')).replace(/^import .*;\s*$/gm,'')+`
const fieldSave=${JSON.stringify(saved)};window.fixture={open(){
 state=JSON.parse(fieldSave);
 const game=state.gameResults.find(g=>g.away===0&&g.home===6);
 const original=game.broadcastEvents.find(e=>e.side==='away'&&e.batterId!=null);
 const e={...original,outcome:'사구',pitcherEjected:true,headshot:true,bases:[null,null,null],afterBases:[original.batterId,null,null],
  outsBefore:0,outsAfter:0,runs:0,rbiDelta:0,score:0,runnerOuts:[],tagUpPlay:undefined,groundPlay:undefined,battedBall:undefined,hitDelta:0,walkDelta:0,errorDelta:0,
  pitchSequence:[{number:1,type:'직구',velocity:145,zoneX:-9,zoneY:-3,call:'사구',ballsAfter:0,strikesAfter:0}]};
 delete e.defensivePlan;delete e.pitcherChange;
 game.leagueIncidents=[{type:'bench',reportSigned:true,eventIndex:0,participants:[{playerId:e.pitcherId},{playerId:e.batterId}]}];
 game.broadcastEvents=[e,{...e,batterId:game.awayBatters.at(-1).id,bases:e.afterBases,afterBases:e.afterBases,outcome:'삼진',outsBefore:e.outsAfter,outsAfter:3,runs:0,rbiDelta:0,hitDelta:0,battedBall:undefined,pitchSequence:[]}];game.awayRuns=0;game.homeRuns=0;game.awayScore=0;game.homeScore=0;beOpenGameReplay(game.day,game.away);const d=beBroadcastDefense(e);return {event:e,defense:d};},snapshot(){return JSON.stringify([state.players,state.gameResults])}};window.ready=true;
`;
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.json':'application/json','.svg':'image/svg+xml','.wav':'audio/wav'};
const server=http.createServer((req,res)=>{const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';if(name==='app.js'){res.setHeader('Content-Type','text/javascript');return res.end(harness)}if(name==='update.js'){res.setHeader('Content-Type','text/javascript');return res.end('')}const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)){res.writeHead(404);return res.end()}try{res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file))}catch{res.writeHead(404);res.end()}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});try{for(const width of [390,1280]){const page=await browser.newPage({viewport:{width,height:1080},serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.clock.install();await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.ready);const data=await page.evaluate(()=>fixture.open()),baseline=await page.evaluate(()=>fixture.snapshot());await page.waitForFunction(()=>document.querySelector('.be-stadium')?.dataset.batterRegistered==='true'&&!document.querySelector('#be-replay-next').disabled);await page.locator('#be-replay-sound').uncheck();await page.locator('#be-replay-next').click();await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)));const stadium=page.locator('.be-stadium');
 let badge=false,cut=false;
 for(let i=0;i<100;i++){
  await page.clock.runFor(80);
  const state=await stadium.evaluate(s=>({...s.dataset}));
  if(state.hbp==='head'&&!state.bench)badge=true;
  if(state.bench){
   assert.equal(state.park,'3d');assert.equal(state.homeKit,'6');assert.equal(state.awayKit,'0');
   cut=true;break;
  }
 }
 assert.ok(badge,'headshot alert before the cut');assert.ok(cut,'bench report triggers cut');
 await page.clock.runFor(3100);
 await page.screenshot({path:'/tmp/bench-'+width+'.png'});
 await page.clock.runFor(1450);
 assert.equal(await stadium.getAttribute('data-bench'),null);
 assert.equal(await page.evaluate(()=>fixture.snapshot()),baseline);
 assert.deepEqual(errors,[]);
 console.log('PASS headshot, team kits, 3D incident and return to play',width);
 await page.close();
 }}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
