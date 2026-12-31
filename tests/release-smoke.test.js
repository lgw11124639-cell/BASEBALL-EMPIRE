// BASEBALL EMPIRE release smoke gate (read-only).
// Run from repository root: node tests/release-smoke.test.js
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
for(const file of ['app.js','sw.js','update.js']){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  const syntaxSource=file==='app.js'?source.replace(/^\s*import\s+[^;]+;\s*/gm,'').replace(/^\s*export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm,''):source;
  new vm.Script(syntaxSource,{filename:file});
  console.log('PASS syntax:',file);
}
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert(/app\.js\?v=[^"'\s]+/.test(html),'versioned app.js URL missing');
const version=JSON.parse(fs.readFileSync(path.join(root,'version.json'),'utf8'));
const updater=fs.readFileSync(path.join(root,'update.js'),'utf8');
assert.ok(html.includes('app.js?v='+version.build),'HTML build matches version manifest');
assert.ok(html.includes('update.js?v='+version.build),'updater cache key matches build');
assert.ok(updater.includes("CURRENT='"+version.version+"'"),'displayed version matches manifest');
assert.ok(updater.includes("BUILD='"+version.build+"'"),'updater build matches manifest');
console.log('PASS: consistent versioned PWA app entry and updater');
const deploy=fs.readFileSync(path.join(root,'.github/workflows/deploy-pages.yml'),'utf8'),mobileBuild=fs.readFileSync(path.join(root,'scripts/build-mobile.mjs'),'utf8');
for(const file of ['broadcast-game-actor.mjs','broadcast-batter.mjs','broadcast-markings.mjs','broadcast-appearance.mjs','broadcast-pitcher-skin.mjs']){assert.ok(fs.existsSync(path.join(root,file)),file+' exists');assert.ok(deploy.includes(file),file+' is deployed to Pages');assert.ok(mobileBuild.includes(file),file+' is packaged for mobile');}
console.log('PASS: complete renderer dependencies in web and mobile releases');
for(const file of ['pitching-awards.test.js','minor-record-audit.test.js','minor-season-totals.test.js','inning-progression.test.js','day-save.test.js']){
  const result=spawnSync(process.execPath,[path.join(__dirname,file)],{encoding:'utf8',timeout:30000});
  if(result.stdout)process.stdout.write(result.stdout);
  if(result.stderr)process.stderr.write(result.stderr);
  assert.equal(result.status,0,file+' failed or timed out');
}
console.log('PASS: release smoke checks (static + synthetic fixtures)');
console.log('NOTE: Browser/PWA and full multi-season simulation still require integration testing.');
