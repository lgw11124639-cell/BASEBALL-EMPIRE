// Inspect recorded request timings only. Never advance a day, restore a full
// world, read account credentials or change a production database.
import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
const file=resolve(process.argv[2]||'/opt/baseball-empire-api/data/saves.sqlite');
const db=new DatabaseSync(file,{readOnly:true});
try{
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='be_day_requests'").get())throw Error('Day request receipt table missing');
 let count=0;
 for(const row of db.prepare('SELECT response FROM be_day_requests ORDER BY rowid DESC LIMIT 5').iterate()){
  const receipt=JSON.parse(row.response);if(!receipt.day?.from||!receipt.day?.to)continue;
  console.log(JSON.stringify({stage:'committed-day-timing',databaseReadOnly:true,productionWrites:false,from:receipt.day.from,to:receipt.day.to,timing:receipt.day.timing}));count++;
 }
 console.log(JSON.stringify({success:true,recordedRequests:count,productionWrites:false,saveSimulationPerformed:false}));
}finally{db.close()}
