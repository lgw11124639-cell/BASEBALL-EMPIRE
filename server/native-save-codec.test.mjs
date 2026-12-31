import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeSaveCodec,nativeWireDelta} from './native-save-codec.mjs';
import {createSaveWireCodec} from './save-wire-codec.mjs';
import {packNativeSave,restoreNativeSave,NATIVE_SAVE_MANIFEST,isNativeSave} from '../native-save.js';
const seed=()=>({year:2046,day:110,teamId:0,seasonStartDate:'2046-01-01',teams:Array.from({length:10},(_,id)=>({id,name:'T'+id,city:'C',wins:10,losses:9,draws:0})),players:Array.from({length:180},(_,id)=>({id,name:'P'+id,profile:{baseball:{fatigue:2}},games:12})),gameResults:[{year:2046,day:109,away:0,home:1,awayRuns:4,homeRuns:5,broadcastEvents:[{inning:2,text:'중계 보존'}]}],history:{seasons:{2045:{year:2045,complete:true,players:[{id:1,hits:100}]}}},amateurCareerArchive:Object.fromEntries(Array.from({length:140},(_,i)=>['P'+i,[{year:2045,hits:i}]])),unknownExtension:{preserved:true}});
test('server JSON parts preserve legacy saves, replays and unknown fields without inner compression',async()=>{
 const original=seed(),legacy=await createSaveWireCodec().pack(original),codec=createNativeSaveCodec();
 const decoded=await codec.restore(legacy),wire=await codec.pack(decoded);
 assert.ok(isNativeSave(wire));assert.equal(wire[NATIVE_SAVE_MANIFEST].version,1);
 assert.ok(Object.keys(wire).filter(k=>k.startsWith('beServerPart_')).every(k=>typeof wire[k]==='object'));
 assert.deepEqual(restoreNativeSave(wire,{clone:true}),original);
 assert.deepEqual(await createSaveWireCodec().restore(wire),original);
 const oldClient=await createSaveWireCodec().pack(await createSaveWireCodec().restore(wire));
 assert.deepEqual(await createSaveWireCodec().restore(oldClient),original);
 assert.deepEqual(original,seed());
});
test('native incremental updates reuse unchanged histories and remove obsolete parts',async()=>{
 const codec=createNativeSaveCodec(),first=await codec.pack(seed()),before=restoreNativeSave(first,{clone:true});
 const baseline=nativeWireDelta({},first).fieldHashes;
 const changed=structuredClone(before);changed.day++;changed.players.splice(2);changed.players[0].games++;
 const wire=await codec.pack(changed),delta=nativeWireDelta(first,wire,baseline);
 assert.ok(delta.unset.length>0);assert.ok(!Object.hasOwn(delta.set,'beServerPart_history_seasons_2045_players_0'));
 const combined={...first,...delta.set};for(const key of delta.unset)delete combined[key];
 const next=restoreNativeSave(combined,{previousWire:first,previousState:before,changedKeys:[...Object.keys(delta.set),...delta.unset]});
 assert.deepEqual(next,changed);assert.equal(next.history,before.history);
 const broken=structuredClone(wire);delete broken[wire[NATIVE_SAVE_MANIFEST].fields.players.parts[0]];
 assert.throws(()=>restoreNativeSave(broken),/Missing/);
});
test('append proof requires untouched canonical archive rows, and rejects in-place edits to an old row',async()=>{
 const seed=()=>({year:2046,day:280,players:[],teams:[],gameResults:[],nationalTeamResults:{event:{matchResults:[{id:1,score:0,replay:'past'.repeat(1000)},{id:2,score:1,replay:'past'.repeat(1000)}]}}});
 for(const editOld of [false,true]){
  const codec=createNativeSaveCodec(),wire=JSON.parse(JSON.stringify(await codec.pack(seed()))),state=await codec.restore(wire,{takeOwnership:true});codec.track(state,wire);
  if(editOld)state.nationalTeamResults.event.matchResults[0].score=2;
  state.nationalTeamResults.event.matchResults.push({id:3,score:NaN,omitted:undefined});const packed=await codec.pack(state);
  const key='beServerPart_nationalTeamResults_event_matchResults_0';assert.equal(codec.appendStarts().get(key),editOld?undefined:2);const {normalizeNativeWire}=await import('./native-save-codec.mjs'),normalized=normalizeNativeWire(wire,packed,nativeWireDelta(wire,packed),codec.appendStarts());assert.deepEqual(normalized,JSON.parse(JSON.stringify(packed)));assert.equal(normalized[key][0]===wire[key][0],!editOld);codec.release();assert.equal(codec.appendStarts().size,0);
 }
});
test('player snapshots detect in-place leaf mutations and preserve canonical sparse results',async()=>{
 const {snapshotPlayerPart,diffPlayerPart}=await import('./native-save-codec.mjs'),{applyNativeValuePatch}=await import('../native-save.js');
 const rows=[{id:1,hits:2,remove:true,profile:{baseball:{fatigue:1},history:[{year:2045,hits:80}],photo:'immutable'.repeat(2000)}},{id:2,name:'old'}],acknowledged=structuredClone(rows),snapshot=snapshotPlayerPart(rows);
 rows[0].hits++;rows[0].profile.baseball.fatigue=3;delete rows[0].remove;rows[0].omitted=undefined;rows[1].name=null;rows.push({id:3,value:NaN});const next=JSON.parse(JSON.stringify(rows)),ops=diffPlayerPart(snapshot,next),applied=applyNativeValuePatch(acknowledged,ops);
 assert.deepEqual(applied,next);assert.equal(applied[0].profile.history,acknowledged[0].profile.history);assert.equal(applied[0].profile.photo,acknowledged[0].profile.photo);
 assert.deepEqual(applyNativeValuePatch(acknowledged,diffPlayerPart(snapshot,[next[0]])),[next[0]]);
});
test('large tournament directories upgrade legacy map parts without losing matches or disabling incremental writes',async()=>{
 const original={year:2160,day:10,players:[],teams:[],gameResults:[],nationalTeamResults:Object.fromEntries(Array.from({length:130},(_,i)=>[(2030+i)+'-WBC',{year:2030+i,event:'WBC',finished:true,matchResults:[{day:1,homeRuns:1,awayRuns:0,broadcastEvents:[{outcome:'홈런',pitchSequence:[{zoneX:50,zoneY:50}]}]}]}]))};
 const legacy=packNativeSave(original),field=NATIVE_SAVE_MANIFEST;
 for(const key of Object.keys(legacy))if(key.startsWith('beServerPart_nationalTeamResults_'))delete legacy[key];
 const entries=Object.entries(original.nationalTeamResults),parts=['beServerPart_nationalTeamResults_0','beServerPart_nationalTeamResults_1'];legacy[parts[0]]=entries.slice(0,128);legacy[parts[1]]=entries.slice(128);legacy[field].fields.nationalTeamResults={kind:'map',length:130,parts};
 const restored=restoreNativeSave(legacy),codec=createNativeSaveCodec(),tracked=codec.track(restored,legacy),wire=await codec.pack(tracked.state);
 assert.equal(wire[field].version,1);assert.equal(wire[field].fields.nationalTeamResults.kind,'object');assert.deepEqual(JSON.parse(JSON.stringify(restoreNativeSave(wire))),original);
 const delta=nativeWireDelta(legacy,wire);assert.ok(parts.every(key=>delta.unset.includes(key)));codec.release();
 const next=createNativeSaveCodec(),tracking=next.track(restoreNativeSave(wire),wire);tracking.state.nationalTeamResults['2159-WBC'].matchResults[0].homeRuns=2;const edited=await next.pack(tracking.state),changes=nativeWireDelta(wire,edited,null,next.reusedFields());
 assert.equal(restoreNativeSave(edited).nationalTeamResults['2159-WBC'].matchResults[0].homeRuns,2);assert.ok(next.reusedFields().has('beServerPart_nationalTeamResults_2030-WBC_matchResults_0'));assert.equal(restoreNativeSave(edited).nationalTeamResults['2030-WBC'].matchResults[0].homeRuns,1);next.release();
});
