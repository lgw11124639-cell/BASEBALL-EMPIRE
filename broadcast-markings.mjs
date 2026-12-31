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
export function uniformPanelScale(kind,index,geometry=null){
 if(!geometry)return [1,1];const row=kind==='whole'?0:Math.floor(index/10),frame=kind==='whole'?5+index/7:index%10,lo=Math.floor(frame),hi=Math.ceil(frame),t=frame-lo,mix=rows=>rows[row][lo].map((v,k)=>v+(rows[row][hi][k]-v)*t),from=mix(geometry.reference),to=mix(geometry.bounds);return [(to[2]-to[0])/(from[2]-from[0]),(to[3]-to[1])/(from[3]-from[1])];
}
export function uniformPanel(kind,index,motion='swing',geometry=null){
 const panel=kind==='whole'?wholePanels[index]:kind==='batter'?batPanels[motion]?.[index]:pitchPanels[Math.floor(index/10)]?.[index%10];if(!panel)return null;let [x,y,width,angle]=panel;
 if(geometry){const row=kind==='whole'?0:Math.floor(index/10),frame=kind==='whole'?5+index/7:index%10,lo=Math.floor(frame),hi=Math.ceil(frame),t=frame-lo,mix=rows=>rows[row][lo].map((v,k)=>v+(rows[row][hi][k]-v)*t),from=mix(geometry.reference),to=mix(geometry.bounds),sx=(to[2]-to[0])/(from[2]-from[0]),sy=(to[3]-to[1])/(from[3]-from[1]);x=to[0]+(x-from[0])*sx;y=to[1]+(y-from[1])*sy;width*=Math.min(1.25,Math.max(.65,sx));}
 return [x,y,width,angle];
}
// Calibrated torso planes, not whole-player bounding boxes. A/B are independent
// shoulder and spine axes so a bent back shears instead of shifting onto an arm.
const backPlanes=[
 {0:[121,201,18,36,0,0,1],1:[131,202,13,34,0,0,1],2:[130,202,12,34,0,0,1],6:[199,208,27,34,-.18,-.25,1],7:[235,204,31,31,.12,-.45,1],8:[248,201,29,29,.10,-.50,1],9:[246,195,25,33,.12,-.30,1]},
 {0:[121,201,18,36,0,0,1],1:[146,202,14,34,0,0,1],2:[135,201,13,34,-.03,0,1],6:[194,211,24,34,-.20,-.25,1],7:[212,205,30,30,-.08,-.45,1],8:[224,201,27,28,.15,-.65,1],9:[219,190,27,34,.10,-.30,1]},
 {0:[122,201,18,36,0,0,1],1:[133,202,13,34,0,0,1],2:[142,202,13,34,-.02,0,1],6:[221,235,33,34,.08,-.45,1],7:[241,231,34,29,.10,-.60,1],8:[250,228,30,26,.20,-.60,1],9:[239,211,29,35,.15,-.45,1]},
 {0:[122,201,18,36,0,0,1],1:[124,202,13,34,-.05,-.05,1],2:[141,203,12,34,-.02,-.08,1],6:[207,253,24,38,.90,-1,.35],7:[213,249,26,38,.95,-1.2,.25],8:[233,236,24,28,.65,-.90,.40],9:[230,205,28,34,.15,-.45,1]}
];
const wholeBackPlanes={5:[197,211,24,31,-.15,-.20,1],6:[198,210,26,32,-.15,-.23,1],7:backPlanes[0][6]};
export function uniformBackPanel(kind,index,geometry=null){
 const p=kind==='whole'?wholeBackPlanes[index]:kind==='pitcher'?backPlanes[Math.floor(index/10)]?.[index%10]:null;if(!p)return null;
 let [x,y,width,height,angle,shear,vertical]=p;const [sx,sy]=uniformPanelScale(kind,index,geometry);
 if(geometry){const row=kind==='whole'?0:Math.floor(index/10),frame=kind==='whole'?5+index/7:index%10,lo=Math.floor(frame),hi=Math.ceil(frame),t=frame-lo,mix=rows=>rows[row][lo].map((v,k)=>v+(rows[row][hi][k]-v)*t),from=mix(geometry.reference),to=mix(geometry.bounds);x=to[0]+(x-from[0])*sx;y=to[1]+(y-from[1])*sy;}
 return {center:[x,y],size:[width,height],basis:[Math.cos(angle)*sx,Math.sin(angle)*sy,shear*sx,vertical*sy]};
}
export function uniformMarkingLight(spec){const hex=spec?.wardrobeColors?.[0];if(typeof hex!=='string'||!/^#[0-9a-f]{6}$/i.test(hex))return null;return ([1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0))>.62;}
export function uniformSkinCoverage(x,y,panel,kind='pitcher'){
 if(kind==='batter')return y<192&&!(x>=162&&x<=258&&y>=85);
 const [cx,cy,w,a]=panel,dx=x-cx,dy=y-cy,lx=Math.cos(a)*dx+Math.sin(a)*dy,ly=-Math.sin(a)*dx+Math.cos(a)*dy;
 return ly<=28&&!(Math.abs(lx)<Math.max(28,w*1.5)&&ly>-32);
}
const jerseyDigits={
 '0':'M12 0H68L80 12V128L68 140H12L0 128V12Z M24 24V116H56V24Z',
 '1':'M24 0H56V116H76V140H8V116H28V28H4V12Z',
 '2':'M12 0H68L80 12V66L24 110V116H80V140H0V98L56 54V24H24V42H0V12Z',
 '3':'M0 0H68L80 12V58L68 70L80 82V128L68 140H0V116H56V84H24V58H56V24H0Z',
 '4':'M44 0H74V86H80V110H74V140H48V110H0V86Z M28 86H48V40Z',
 '5':'M0 0H80V24H24V54H68L80 66V128L68 140H0V116H56V80H0Z',
 '6':'M12 0H80V24H24V54H68L80 66V128L68 140H12L0 128V12Z M24 80V116H56V80Z',
 '7':'M0 0H80V28L42 140H14L54 24H0Z',
 '8':'M12 0H68L80 12V58L68 70L80 82V128L68 140H12L0 128V82L12 70L0 58V12Z M24 24V56H56V24Z M24 84V116H56V84Z',
 '9':'M12 0H68L80 12V128L68 140H0V116H56V86H12L0 74V12Z M24 24V60H56V24Z'
};
function makeStamp(identity,light){
 const stamp=document.createElement('canvas');stamp.width=256;stamp.height=288;const c=stamp.getContext('2d');c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.fillStyle=light?'#152b43':'#fffdf2';c.strokeStyle=light?'#f8f6ee':'#17283b';c.lineWidth=2;
 if(identity.name){const letters=[...identity.name],step=228/letters.length;c.font='800 72px "Noto Sans CJK KR", "Malgun Gothic", sans-serif';for(let i=0;i<letters.length;i++){const t=letters.length===1?0:i/(letters.length-1)-.5;c.save();c.translate(128+(i-(letters.length-1)/2)*step,46+32*t*t);c.rotate(t*.3);c.strokeText(letters[i],0,0,step*.92);c.fillText(letters[i],0,0,step*.92);c.restore()}}
 if(identity.number){const digits=[...identity.number],scaleX=Math.min(1.3,222/(digits.length*88-8)),scaleY=1.28,total=(digits.length*88-8)*scaleX;c.save();c.translate((256-total)/2,102);c.scale(scaleX,scaleY);for(let i=0;i<digits.length;i++){const path=new Path2D(jerseyDigits[digits[i]]);c.save();c.translate(i*88,0);c.stroke(path);c.fill(path,'evenodd');c.restore()}c.restore()}
 return c.getImageData(0,0,256,288).data;
}
export function uniformBackVisible(kind,index){return kind!=='batter'&&!(kind==='pitcher'&&[3,4,5].includes(index%10))&&!(kind==='whole'&&index<5)}
export function uniformMarkingTexture(identity){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=288;const ctx=canvas.getContext('2d');for(let i=0;i<2;i++){const image=ctx.createImageData(256,288);image.data.set(makeStamp(identity,Boolean(i)));ctx.putImageData(image,i*256,0)}return canvas}

const luminance=(data,i)=>(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)/255;
// Inverse cylindrical projection plus measured cloth-light gradients. Alpha is untouched.
export function markUniformAtlas(image,identity,kind='pitcher',motion='swing',geometry=null){
 if(kind==='batter'||!identity.number&&!identity.name)return image;
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
 const columns=canvas.width/384,count=canvas.height/384*columns,stamps=new Map();
 for(let frame=0;frame<count;frame++){
  const panel=uniformPanel(kind,frame,motion,geometry);if(!panel||kind==='pitcher'&&[3,4,5].includes(frame%10)||kind==='whole'&&frame<5)continue;const [cx,cy,baseWidth,angle]=panel,ox=frame%columns*384,oy=Math.floor(frame/columns)*384,source=ctx.getImageData(ox,oy,384,384),original=source.data,out=new Uint8ClampedArray(original),center=(Math.round(cy)*384+Math.round(cx))*4;if(original[center+3]<180)continue;
  const mid=luminance(original,center),light=mid>.62,key=String(light);if(!stamps.has(key))stamps.set(key,makeStamp(identity,light,kind==='batter'));const stamp=stamps.get(key),panelScale=uniformPanelScale(kind,frame,geometry),width=Math.min(43*panelScale[0],Math.max(15*panelScale[0],baseWidth*1.15)),height=36*panelScale[1],cos=Math.cos(angle),sin=Math.sin(angle),bend=.64;
  const sample=(x,y,ch)=>{const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,at=(iy*256+ix)*4+ch;return (stamp[at]*(1-fx)+stamp[at+4]*fx)*(1-fy)+(stamp[at+1024]*(1-fx)+stamp[at+1028]*fx)*fy};
  for(let y=Math.max(1,Math.floor(cy-40));y<Math.min(383,cy+40);y++)for(let x=Math.max(1,Math.floor(cx-43));x<Math.min(383,cx+43);x++){
   const at=(y*384+x)*4;if(original[at+3]<210)continue;const dx=x-cx,dy=y-cy,lx=cos*dx+sin*dy,ly=-sin*dx+cos*dy,v0=ly/height,perspective=1-.12*(v0+.5),argument=lx/(width*.5*perspective)*Math.sin(bend);if(Math.abs(argument)>=Math.sin(bend))continue;
   const lum=luminance(original,at),gx=luminance(original,at+4)-luminance(original,at-4),gy=luminance(original,at+1536)-luminance(original,at-1536),u=Math.asin(argument)/(2*bend),v=v0-.11*(u*u-.12)+Math.max(-.045,Math.min(.045,gy*.2));let su=u+Math.max(-.035,Math.min(.035,gx*.14)),sv=v;
   if(identity.mirror)su=-su;const tx=(su+.5)*255,ty=(sv+.5)*287;if(tx<1||tx>=254||ty<1||ty>=286)continue;
   const alpha=sample(tx,ty,3)/255*.97;if(alpha<.01)continue;const shade=Math.max(.48,Math.min(1.12,lum/Math.max(.15,mid))),inkShade=.52+.48*shade;
   for(let c=0;c<3;c++)out[at+c]=Math.round(original[at+c]*(1-alpha)+Math.min(255,sample(tx,ty,c)*inkShade)*alpha);
  }
  source.data.set(out);ctx.putImageData(source,ox,oy);
 }
 return canvas;
}
