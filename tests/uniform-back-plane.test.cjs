const assert=require('node:assert/strict');
(async()=>{const {uniformBackPanel,uniformMarkingLight}=await import('../broadcast-markings.mjs');
 for(const [index,x,y]of [[17,212,205],[18,224,201],[19,219,190],[28,250,228],[29,239,211]]){const p=uniformBackPanel('pitcher',index);assert.deepEqual(p.center,[x,y],'registered back center stays away from arm and shoulder');assert.ok(p.basis[2]<0,'spine axis follows the forward lean');}
 for(let row=0;row<4;row++)for(const frame of [0,1,2,6,7,8,9]){const p=uniformBackPanel('pitcher',row*10+frame),b=p.basis;assert.ok(Math.abs(b[0]*b[3]-b[1]*b[2])>.2,'no collapsed or flipped back plane');}
 assert.equal(uniformBackPanel('pitcher',14),null,'front jersey has no name/number plane');assert.deepEqual(uniformBackPanel('whole',7),uniformBackPanel('pitcher',6),'overhand endpoint shares the same back plane');assert.equal(uniformMarkingLight({wardrobeColors:['#b5b8c0']}),true);assert.equal(uniformMarkingLight({wardrobeColors:['#538dc3']}),false);
 console.log('PASS calibrated back/spine planes, follow-through anchors, front exclusion and fixed uniform ink colors');
})().catch(e=>{console.error(e);process.exitCode=1});
