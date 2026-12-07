import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium,webkit} from '@playwright/test';

const root=process.cwd();
const fixture='<!doctype html><html><body><script type="module">import {cloudGate} from "/cloud-only.js";window.readyCalls=0;window.gateError=null;cloudGate(data=>{window.readyCalls++;window.loadedSave=data}).catch(e=>window.gateError=String(e));</script></body></html>';
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/auth-fixture.html'){res.setHeader('Content-Type','text/html');res.end(fixture);return;}
  const file=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
  res.setHeader('Content-Type',extname(file)==='.js'?'text/javascript':'text/plain');
  res.end(await readFile(file));
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const api='https://baseball-empire-save.duckdns.org';
const key='be-cloud-session-v1';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, Authorization, If-Match','Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS','Access-Control-Expose-Headers':'Retry-After'};
async function scenario(browser,options,run){
 const context=await browser.newContext({viewport:{width:390,height:844}});
 if(options.session)await context.addInitScript(({key})=>localStorage.setItem(key,JSON.stringify({token:'mock-expired-session',username:'MockUser',expiresAt:Date.now()+60000})),{key});
 const requests=[];
 await context.route(api+'/**',async route=>{
  const req=route.request();
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
  const path=new URL(req.url()).pathname;
  requests.push({path,method:req.method(),body:req.postDataJSON()});
  if(options.delay&&path==='/v2/auth/login')await new Promise(r=>setTimeout(r,options.delay));
  const reply=path==='/v2/auth/login'
   ?{status:options.loginStatus??401,body:options.loginStatus===200?{token:'mock-success-token'}:{error:options.loginStatus===429?'too many attempts':'invalid credentials'}}
   :path==='/v2/engine/status'
   ?{status:options.session?401:200,body:options.session?{error:'unauthorized'}:{enabled:true,serverOwned:true,canAdvance:true}}
   :path==='/v2/saves/main'
   ?{status:options.saveStatus??404,body:{error:options.saveStatus===401?'unauthorized':'not found'}}
   :{status:500,body:{error:'unexpected test request: '+path}};
  await route.fulfill({status:reply.status,headers:{...cors,...(options.retryAfter?{'Retry-After':options.retryAfter}:{})},contentType:'application/json',body:JSON.stringify(reply.body)});
 });
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(origin+'/auth-fixture.html');
 await page.locator('#be-cloud-gate').waitFor();
 const name=page.getByRole('textbox',{name:'아이디',exact:true});
 const pass=page.getByLabel('비밀번호',{exact:true});
 const button=page.locator('.cloud-gate-submit');
 const message=page.locator('.cloud-gate-message');
 const fill=async()=>{await name.fill('  MixedCase_User  ');await pass.fill(' synthetic password  ');};
 const loginCount=()=>requests.filter(r=>r.path==='/v2/auth/login').length;
 try{
  await run({page,name,pass,button,message,fill,requests,loginCount});
  assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>window.gateError),null);
  assert.ok(requests.every(r=>r.method==='GET'||(r.method==='POST'&&r.path==='/v2/auth/login')),'Never register, reset, or write saves');
 }finally{await context.close();}
}
try{
 for(const [label,type] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await type.launch();
  try{
   await scenario(browser,{delay:200},async({page,name,pass,button,message,fill,requests,loginCount})=>{
    for(const input of [name,pass]){
     assert.equal(await input.getAttribute('autocapitalize'),'none');
     assert.equal(await input.getAttribute('autocorrect'),'off');
     assert.equal(await input.getAttribute('spellcheck'),'false');
    }
    await fill();
    await pass.evaluate(el=>{for(let i=0;i<12;i++)el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
    await message.getByText('아이디 또는 비밀번호가 일치하지 않습니다.',{exact:false}).waitFor();
    assert.equal(loginCount(),1);
    assert.deepEqual(requests[0].body,{username:'MixedCase_User',password:' synthetic password  '});
    assert.equal(await pass.inputValue(),' synthetic password  ');
    assert.equal(await page.evaluate(()=>window.readyCalls),0);
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null);
    assert.equal(await button.isEnabled(),true);
   });
   await scenario(browser,{loginStatus:429,retryAfter:'1'},async({page,pass,button,message,fill,loginCount})=>{
    await fill();await button.click();
    await page.waitForFunction(()=>document.querySelector('.cloud-gate-submit').textContent.includes('다시 시도까지'));
    assert.equal(await button.isDisabled(),true);
    await pass.evaluate(el=>{for(let i=0;i<5;i++)el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));});
    await page.waitForFunction(()=>!document.querySelector('.cloud-gate-submit').disabled);
    assert.equal(loginCount(),1,'Cooldown must never automatically retry');
    assert.match(await message.textContent(),/일시적으로 제한/);
   });
   await scenario(browser,{loginStatus:429},async({page,button,message,fill,loginCount})=>{
    await fill();await button.click();
    await page.waitForFunction(()=>document.querySelector('.cloud-gate-message').textContent.includes('일시적으로 제한'));
    assert.equal(await button.isEnabled(),true);
    assert.doesNotMatch(await button.textContent(),/초/);
    assert.equal(loginCount(),1);
   });
   await scenario(browser,{session:true},async({page,name,pass,message,loginCount})=>{
    await page.waitForFunction(()=>document.querySelector('.cloud-gate-message').textContent.includes('세션이 만료'));
    assert.equal(await name.isVisible(),true);assert.equal(await pass.isVisible(),true);
    assert.equal(await page.locator('.cloud-gate-toggle').isVisible(),true);
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null);
    assert.equal(loginCount(),0);
   });
   await scenario(browser,{loginStatus:200},async({page,button,fill})=>{
    await fill();await button.click();await page.waitForFunction(()=>window.readyCalls===1);
    assert.equal(await page.locator('#be-cloud-gate').count(),0);
    assert.equal(await page.evaluate(()=>window.loadedSave),null);
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).token,key),'mock-success-token');
   });
   await scenario(browser,{loginStatus:200,saveStatus:401},async({page,button,name,fill})=>{
    await fill();await button.click();
    await page.waitForFunction(()=>document.querySelector('.cloud-gate-message').textContent.includes('로그인 후 서버 인증이 거절'));
    assert.equal(await name.isVisible(),true);
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null);
    assert.equal(await page.evaluate(()=>window.readyCalls),0);
   });
   console.log(label+': 6 mobile login scenarios passed (all API requests mocked)');
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.close(r));}
