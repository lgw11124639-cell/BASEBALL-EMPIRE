import test from 'node:test';import assert from 'node:assert/strict';import {gzipSync,gunzipSync} from 'node:zlib';
import {packNativeSave,compressedNativeWire,restoreNativeSave,copyNativeWire,applyNativeValuePatch} from '../native-save.js';
const encode=wire=>Object.fromEntries(Object.entries(wire).map(([key,value])=>[key,key.startsWith('beServerPart_')?gzipSync(JSON.stringify(value)).toString('base64'):value]));
test('compressed bootstrap and wire copies do not decode archives; arrays preserve complete JSON and iteration',()=>{
 const original={schema:1,year:2046,day:2,players:Array.from({length:130},(_,id)=>({id,name:'p'+id})),gameResults:Array.from({length:10},(_,day)=>({day,broadcastEvents:[{text:'event'+day}]})),amateurCareerArchive:{2040:{players:Array.from({length:75},(_,id)=>({id}))}}};
 let reads=0;const wire=compressedNativeWire(encode(packNativeSave(original)),{decode:b=>gunzipSync(Buffer.from(b,'base64')).toString(),maxChars:100,onDecode:()=>reads++}),state=restoreNativeSave(wire);
 assert.equal(reads,0,'opening a world must not hydrate historical chunks');assert.equal(state.day,2);assert.equal(state.gameResults.length,10);assert.equal(reads,0);assert.equal(state.players.length,130);assert.equal(reads,3,'only the live player directory is materialized');
 assert.deepEqual(state.players.slice(62,67),original.players.slice(62,67));assert.equal(state.players.find(p=>p.id===129).name,'p129');assert.ok(state.players.every(p=>p.id>=0));
 assert.deepEqual(JSON.parse(JSON.stringify(state)),original,'all deferred history remains available without deleting records');
 const before=reads,next=copyNativeWire(wire,{day:3});assert.equal(reads,before,'copying the acknowledged wire must not invoke part getters');
 const key='beServerPart_players_0',changed=applyNativeValuePatch(wire[key],[['set',[0,'name'],'updated']]);
 Object.defineProperty(next,key,{value:changed,enumerable:true,writable:true,configurable:true});
 const restored=restoreNativeSave(next,{previousWire:wire,previousState:state,changedKeys:['day',key]});assert.equal(restored.players[0].name,'updated');assert.equal(state.players[0].name,'p0');assert.equal(restored.day,3);assert.equal(restored.gameResults,state.gameResults);
});
test('compressed HTTP snapshot is session scoped and does not advance the save',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{createAdvanceDayRoute}=await import('./advance-day-route.mjs');
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE be_save_shard_meta(user_id INTEGER,slot TEXT,rev INTEGER,updated_at TEXT,digest TEXT,compressed_bytes INTEGER,PRIMARY KEY(user_id,slot));CREATE TABLE be_save_shards(user_id INTEGER,slot TEXT,field TEXT,content BLOB,PRIMARY KEY(user_id,slot,field))');
 const source={schema:1,year:2046,day:9,players:[{id:1}],gameResults:[],history:{seasons:{2040:{note:'retained'}}}};
 db.prepare("INSERT INTO be_save_shard_meta VALUES(1,'main',7,'now','digest',0)").run();const insert=db.prepare("INSERT INTO be_save_shards VALUES(1,'main',?,?)");for(const [key,value] of Object.entries(packNativeSave(source)))insert.run(key,gzipSync(JSON.stringify(value)));
 let reply;const route=createAdvanceDayRoute({db,shards:{},restoreSave(){throw Error('snapshot must not hydrate the engine')},body(){throw Error('GET must not read a body')},response:(res,status,payload)=>reply={status,payload}}),req={url:'/v2/engine/snapshot?userId=1',method:'GET'};
 await route(req,{},null,null);assert.equal(reply.status,401);await route(req,{},null,{user_id:2});assert.equal(reply.status,404);
 await route(req,{},null,{user_id:1});assert.equal(reply.status,200);assert.equal(reply.payload.rev,7);
 const wire=compressedNativeWire(reply.payload.save,{decode:b=>gunzipSync(Buffer.from(b,'base64')).toString()});assert.deepEqual(JSON.parse(JSON.stringify(restoreNativeSave(wire))),source);
 assert.equal(db.prepare('SELECT rev FROM be_save_shard_meta WHERE user_id=1').get().rev,7);assert.equal(db.prepare('SELECT count(*) AS n FROM be_day_requests').get().n,0);db.close();
});
test('roster and standings scans do not repeatedly inflate replay events after LRU eviction',()=>{
 const original={players:[],gameResults:Array.from({length:8},(_,day)=>({day,awayRuns:day,awayPitchers:[{id:1,innings:6}],broadcastEvents:Array.from({length:100},(_,i)=>({text:'Replay event '+i}))}))};
 let reads=0;const wire=compressedNativeWire(encode(packNativeSave(original)),{decode:b=>gunzipSync(Buffer.from(b,'base64')).toString(),maxChars:1,onDecode:()=>reads++}),state=restoreNativeSave(wire);
 const sums=()=>state.gameResults.reduce((sum,g)=>sum+g.awayRuns+g.awayPitchers[0].innings,0);
 sums();assert.equal(reads,8);for(let player=0;player<50;player++)sums();assert.equal(reads,8,'repeated player statistics retain small box scores without replay decoding');
 assert.deepEqual(state.gameResults[0].broadcastEvents,original.gameResults[0].broadcastEvents);assert.equal(reads,9,'replay remains available when explicitly opened');
 assert.deepEqual(JSON.parse(JSON.stringify(state)),original,'summary cache must preserve every replay field');
});
test('live player identity and local profile edits survive repeated directory scans and archive eviction',()=>{
 const original={players:Array.from({length:130},(_,id)=>({id,name:'p'+id,profile:{note:'details '.repeat(50)}})),gameResults:[{day:1,broadcastEvents:[{text:'replay '.repeat(100)}]}]};let reads=0;
 const wire=compressedNativeWire(encode(packNativeSave(original)),{decode:b=>gunzipSync(Buffer.from(b,'base64')).toString(),maxChars:1,onDecode:()=>reads++}),state=restoreNativeSave(wire);
 const player=state.players[0];player.jerseyNumber=42;assert.equal(reads,3);
 assert.equal(state.gameResults[0].broadcastEvents.length,1);const before=reads;
 for(let screen=0;screen<50;screen++){assert.equal(state.players.find(p=>p.id===0),player);assert.equal(state.players.filter(p=>p.id<65).length,65)}
 assert.equal(reads,before,'opening player screens must not repeatedly inflate the player directory');assert.equal(state.players[0].jerseyNumber,42);
 const part='beServerPart_players_0',updated=wire[part].map(p=>({...p,name:p.id===0?'Updated':p.name})),nextWire=copyNativeWire(wire,{[part]:updated});
 const next=restoreNativeSave(nextWire,{previousWire:wire,previousState:state,changedKeys:[part]});
 assert.equal(next.players[0].name,'Updated');assert.equal(next.players[129],state.players[129]);assert.equal(reads,before,'daily updates reuse unchanged player chunks without inflating them again');
});
test('international and minor game facts survive replay eviction without repeated archive inflation',()=>{
 const game=day=>({day,year:2046,homeRuns:day%8,awayRuns:2,homePitchers:[{id:1,name:'투수',outs:18,strikeouts:6}],homeBatters:[{id:2,name:'타자',hits:2}],broadcastEvents:Array.from({length:10},(_,i)=>({outcome:'안타',pitchSequence:[{number:i,zoneX:40,zoneY:60}]}))});
 const games=Array.from({length:130},(_,i)=>game(i+1));const original={year:2046,players:[{id:1}],nationalTeamResults:{'2046-WBC':{year:2046,event:'WBC',matchResults:games,otherMatches:games.slice(0,70)}},minorLeague:{2046:{games}},postseasons:{2046:{games:games.slice(0,8)}}};let reads=0;
 const wire=compressedNativeWire(encode(packNativeSave(original)),{decode:b=>gunzipSync(Buffer.from(b,'base64')).toString(),maxChars:1,onDecode:()=>reads++}),state=restoreNativeSave(wire);
 assert.equal(reads,0);const scan=()=>{let sum=0;for(const rows of [state.nationalTeamResults['2046-WBC'].matchResults,state.nationalTeamResults['2046-WBC'].otherMatches,state.minorLeague[2046].games,state.postseasons[2046].games])for(const g of rows)sum+=g.homeRuns+g.homePitchers[0].strikeouts;return sum};
 const expected=scan(),firstReads=reads;assert.equal(firstReads,9,'only the nine accessed compressed game parts are decoded');for(let n=0;n<8;n++)assert.equal(scan(),expected);assert.equal(reads,firstReads,'facts remain stable after a deliberately tiny replay cache evicts every other payload');
 const first=state.nationalTeamResults['2046-WBC'].matchResults[0];assert.equal(first,state.nationalTeamResults['2046-WBC'].matchResults[0]);assert.deepEqual(first.broadcastEvents,original.nationalTeamResults['2046-WBC'].matchResults[0].broadcastEvents);assert.equal(reads,firstReads+1,'explicit replay access still loads the full stored events');
 assert.deepEqual(JSON.parse(JSON.stringify(state)),original,'all tournament and minor boxes, replays and JSON fields are retained');
 const next=copyNativeWire(wire,{day:3}),before=reads;const restored=restoreNativeSave(next,{previousWire:wire,previousState:state,changedKeys:['day']});scan();assert.equal(restored.nationalTeamResults,state.nationalTeamResults);assert.equal(reads,before,'unchanged game arrays retain their summary objects across daily responses');
});
test('more than 128 tournaments stay metadata-only until a chosen match is opened',()=>{
 const original={year:2160,nationalTeamResults:Object.fromEntries(Array.from({length:130},(_,i)=>[(2030+i)+'-WBC',{year:2030+i,event:'WBC',finished:true,matchResults:[{homeRuns:1,awayRuns:0,broadcastEvents:[{outcome:'안타'}]}]}]))};let reads=0;
 const state=restoreNativeSave(compressedNativeWire(encode(packNativeSave(original)),{decode:b=>gunzipSync(Buffer.from(b,'base64')).toString(),onDecode:()=>reads++}));
 assert.equal(Object.values(state.nationalTeamResults).filter(r=>r.matchResults.length&&r.year<2160).length,130);assert.equal(reads,0,'enumerating tournament metadata must not hydrate played matches');assert.equal(state.nationalTeamResults['2159-WBC'].matchResults[0].homeRuns,1);assert.equal(reads,1,'only the selected tournament is opened');assert.deepEqual(state.nationalTeamResults['2159-WBC'].matchResults[0].broadcastEvents,[{outcome:'안타'}]);
});
