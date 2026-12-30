// Mark complete uniform textures before the existing pose/flow transform.
// Coordinates follow the jersey panel, never a screen-space floating label.
export function uniformIdentity(number='',name='',mirror=false){
 const raw=String(number??'').trim(),valid=/^\d{1,3}$/.test(raw)&&Number(raw)<=999;
 return {number:valid?raw:'',name:String(name??'').trim().split(/\s+/).at(-1).slice(0,12),mirror:Boolean(mirror)};
}
const pitchPanels=[
 [[122,201,17,0],[138,202,17,0],[139,201,17,0],[144,205,20,-.12],[165,208,20,-.1],[187,211,24,-.1],[206,205,30,.22],[237,203,23,.2],[258,195,23,.2],[250,190,20,.08]],
 [[122,201,17,0],[153,202,18,0],[145,200,17,0],[148,205,20,-.08],[175,215,22,-.18],[188,219,26,.08],[207,214,29,.35],[237,207,23,.15],[254,196,23,.2],[250,186,20,.05]],
 [[122,201,17,0],[143,201,17,0],[143,201,17,0],[146,208,20,-.2],[182,218,23,-.3],[198,232,27,-.12],[224,236,29,.35],[245,229,24,.12],[266,212,23,.25],[263,194,20,.05]],
 [[122,201,17,0],[141,201,17,0],[142,201,17,0],[159,217,20,-.45],[208,236,22,.5],[230,249,24,.5],[242,248,24,.45],[252,240,23,.4],[265,219,23,.3],[246,197,20,.05]]
];
const wholePanels=[[187,211,24,-.1],[188,211,24,-.06],[194,211,25,0],[204,207,20,.1],[205,207,19,.15],[202,208,25,.2],[202,207,28,.22],[206,205,30,.22]];
const batPanels={swing:[[213,145,22,-.2],[213,146,22,-.2],[221,147,22,-.15],[210,145,22,.1]],bunt:[[213,145,22,-.2],[213,145,22,-.2],[213,145,22,-.2],[213,145,22,-.2]]};
export function markUniformAtlas(image,identity,kind='pitcher',motion='swing',geometry=null){
 if(!identity.number&&!identity.name)return image;
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
 const columns=canvas.width/384,count=canvas.height/384*columns;
 for(let i=0;i<count;i++){
  const panel=kind==='whole'?wholePanels[i]:kind==='batter'?batPanels[motion]?.[i]:pitchPanels[Math.floor(i/10)]?.[i%10];if(!panel)continue;
  let [x,y,width,angle]=panel;
  if(geometry){const row=kind==='whole'?0:Math.floor(i/10),frame=kind==='whole'?5+i/7:i%10,lo=Math.floor(frame),hi=Math.ceil(frame),t=frame-lo,mix=rows=>rows[row][lo].map((v,k)=>v+(rows[row][hi][k]-v)*t),from=mix(geometry.reference),to=mix(geometry.bounds),sx=(to[2]-to[0])/(from[2]-from[0]),sy=(to[3]-to[1])/(from[3]-from[1]);x=to[0]+(x-from[0])*sx;y=to[1]+(y-from[1])*sy;width*=Math.min(1.25,Math.max(.65,sx));}
  const ox=i%columns*384,oy=Math.floor(i/columns)*384,pixel=ctx.getImageData(Math.round(ox+x),Math.round(oy+y),1,1).data;if(pixel[3]<180)continue;
  const light=(pixel[0]*.2126+pixel[1]*.7152+pixel[2]*.0722)>160;
  ctx.save();ctx.translate(ox+x,oy+y);ctx.transform(Math.cos(angle),Math.sin(angle),kind==='pitcher'&&i%10>=7&&i%10<=8?-.3:0,1,0,0);ctx.beginPath();ctx.rect(-width/2-2,-18,width+4,34);ctx.clip();ctx.scale(identity.mirror?-1:1,1);ctx.globalCompositeOperation='source-atop';ctx.globalAlpha=.87;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.fillStyle=light?'#14273d':'#fff9e9';ctx.strokeStyle=light?'#f7f3e8':'#162333';
  if(kind!=='batter'&&identity.name){ctx.font='700 5.5px "Noto Sans CJK KR", "Malgun Gothic", sans-serif';ctx.lineWidth=.35;ctx.strokeText(identity.name,0,-8.5,width*.88);ctx.fillText(identity.name,0,-8.5,width*.88)}
  if(identity.number){ctx.font='900 '+(kind==='batter'?12:16)+'px Arial, sans-serif';ctx.lineWidth=.55;ctx.strokeText(identity.number,0,3,width*.82);ctx.fillText(identity.number,0,3,width*.82)}
  ctx.restore();
 }
 return canvas;
}
