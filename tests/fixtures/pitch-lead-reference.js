function bePitchLeadReference(pitcherId,batterId,batHand,type,calling,count,profile){
 const balls=Number(count?.balls)||0,strikes=Number(count?.strikes)||0,index=Number(count?.pitchIndex)||0,previous=count?.previous;
 const left=batHand==='좌타',outside=left?32:68,trait=pitchTrait(type),best=Number(profile?.best??-1);
 let seed=2166136261;for(const c of [pitcherId,batterId,type,balls,strikes,index,previous?.zoneX,previous?.zoneY].join('|'))seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
 const candidates=[];
 for(const x of [32,50,68])for(const y of [32,50,68]){
  const cell=Math.floor(y/33.334)*3+Math.floor(x/33.334);let weight=1;
  if(best===cell)weight*=.35;
  if(calling?.preference==='바깥쪽'&&x===outside)weight*=1.45;
  if(calling?.preference==='몸쪽'&&x!==50&&x!==outside)weight*=1.45;
  if(trait.drop>=10)weight*=y===68?2:y===32?.45:1;
  if(/직구|포심/.test(type)&&strikes>=1)weight*=y===32?1.6:1;
  if(balls>=2)weight*=x===50&&y===50?2.5:1;
  if(previous&&Math.abs(x-Number(previous.leadTargetX))<12&&Math.abs(y-Number(previous.leadTargetY))<12)weight*=.22;
  candidates.push({x,y,weight});
 }
 let draw=(seed/4294967296)*candidates.reduce((n,p)=>n+p.weight,0),target=candidates[candidates.length-1];for(const p of candidates){draw-=p.weight;if(draw<=0){target=p;break;}}
 let {x,y}=target;
 // Protect against the walk; with two strikes a breaking ball can finish below the zone.
 if(balls===3){x=50+(x-50)*.45;y=50+(y-50)*.45;}
 else if(strikes===2&&trait.drop>=10&&y===68)y=balls<2?85:76;
 return {x:Math.round(x),y:Math.round(y)};
}
