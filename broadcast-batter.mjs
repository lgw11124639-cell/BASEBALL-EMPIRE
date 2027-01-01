import {markUniformAtlas,uniformIdentity,uniformSkinCoverage} from './broadcast-markings.mjs?v=20261101-overseas-lifecycle01';
import {normalizeAppearance,tintSkinPixels} from './broadcast-appearance.mjs?v=20261101-overseas-lifecycle01';
// Register complete generated poses by their shoes, inside the painted batting box.
import {uniformAtlas} from './broadcast-actors.mjs?v=20261101-wardrobe01';
const cache=new Map();
async function loadKit(id,motion,skinTone='source',identity=uniformIdentity()){
 const key=id+':'+motion+':'+skinTone+':'+JSON.stringify(identity);if(cache.has(key))return cache.get(key);
 const pending=(async()=>{const image=new Image();image.src=await uniformAtlas(id,motion);await image.decode();const marked=markUniformAtlas(image,identity,'batter',motion),frames=[];
  for(let n=0;n<4;n++){
   const canvas=document.createElement('canvas');canvas.width=canvas.height=384;const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(marked,n%2*384,Math.floor(n/2)*384,384,384,0,0,384,384);
   const pixels=c.getImageData(0,0,384,384);if(skinTone!=='source'){tintSkinPixels(pixels.data,skinTone,i=>uniformSkinCoverage(i%384,Math.floor(i/384),null,'batter'));c.putImageData(pixels,0,0);}const data=pixels.data;let bottom=0;
   for(let y=230;y<384;y++)for(let x=0;x<384;x++){const at=(y*384+x)*4;if(data[at+3]>160&&Math.max(data[at],data[at+1],data[at+2])<160)bottom=Math.max(bottom,y);}
   let min=384,max=0;for(let y=Math.max(230,bottom-42);y<=bottom;y++)for(let x=0;x<384;x++){const at=(y*384+x)*4;if(data[at+3]>160&&Math.max(data[at],data[at+1],data[at+2])<160){min=Math.min(min,x);max=Math.max(max,x);}}
   if(min>max||!bottom)throw Error('Batter shoes unavailable: '+key+'/'+n);frames.push({canvas,shoe:{min,max,bottom}});
  }return frames;
 })();cache.set(key,pending);for(const old of cache.keys()){if(cache.size<=6)break;if(old!==key)cache.delete(old);}pending.catch(()=>cache.delete(key));return pending;
}
export async function prepareBatterKits(ids){await Promise.all(ids.flatMap(id=>['swing','bunt'].map(motion=>loadKit(id,motion))));}
export async function createBatter(canvas,id){
 const ctx=canvas.getContext('2d',{willReadFrequently:true});canvas.width=1440;canvas.height=1040;
 let frames=await loadKit(id,'swing'),ready=frames,kit=id,motion='swing',appearance=normalizeAppearance({},180),index=0,renderScale=1,layout={min:608,max:644,feet:260,height:80,distant:true,mirror:false},request=0,disposed=false,marking=uniformIdentity();
 function draw(){if(disposed)return;const {shoe}=frames[index],mirror=layout.mirror,min=mirror?384-shoe.max:shoe.min,max=mirror?384-shoe.min:shoe.max;
  const scale=Math.min(80/(384*.9),(layout.max-layout.min-4)*(Number(layout.projection)||1)/Math.max(1,...ready.map(f=>f.shoe.max-f.shoe.min)))*layout.height/80,x=(layout.min+layout.max)/2-(min+max)/2*scale,y=layout.feet-shoe.bottom*scale;
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,1440,1040);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';const projection=Number(layout.projection)||1,center=(layout.min+layout.max)/2;ctx.setTransform(2/projection,0,0,2,2*center*(1-1/projection),0);ctx.save();
  if(mirror){ctx.translate(x+384*scale,y);ctx.scale(-1,1);ctx.drawImage(frames[index].canvas,0,0,384*scale,384*scale);}else ctx.drawImage(frames[index].canvas,x,y,384*scale,384*scale);
  ctx.restore();renderScale=scale;canvas.dataset.frame=String(index);canvas.dataset.footMin=String(center+(x+min*scale-center)/projection);canvas.dataset.footMax=String(center+(x+max*scale-center)/projection);canvas.dataset.feet=String(layout.feet);
 }
 const api={
  pose(value){const next=Math.max(0,Math.min(3,Math.floor(value)));if(next!==index){index=next;draw();}},
  layout(next){if(JSON.stringify(layout)!==JSON.stringify(next)){layout=next;draw();}},
  async setKit(next,nextMotion='swing',value=appearance,identity=uniformIdentity()){const desired=normalizeAppearance(value,180);if(next===kit&&nextMotion===motion&&desired.skinTone===appearance.skinTone&&desired.height===appearance.height&&JSON.stringify(identity)===JSON.stringify(marking))return false;kit=next;motion=nextMotion;appearance=desired;marking=identity;const token=++request,[loaded,stance]=await Promise.all([loadKit(next,nextMotion,appearance.skinTone,identity),loadKit(next,'swing',appearance.skinTone,identity)]);if(token===request&&!disposed){frames=loaded;ready=stance;draw();return true;}return false;},
  strikeZone(){const scale=Math.min(80/(384*.9),(layout.max-layout.min-4)*(Number(layout.projection)||1)/Math.max(1,...ready.map(f=>f.shoe.max-f.shoe.min)))*layout.height/80,feet=ready[0].shoe.bottom;const top=layout.feet+(145-feet)*scale,bottom=layout.feet+(275-feet)*scale,height=bottom-top;return{top,bottom,height,width:(layout.distant?height*.62:Math.max(58,Math.min(78,height*.9)))/(Number(layout.projection)||1)};},
  inspect(){return{kit,motion,index,layout,marking:{...marking},appearance:{...appearance},scale:renderScale,shoe:frames[index].shoe,wholeFrame:true};},
  dispose(){disposed=true;request++;canvas.width=canvas.height=1;}
 };draw();return api;
}
