// The replay diagram is the ground plane of an orthographic broadcast camera.
import * as T from '../../vendor/three/three.module.js';
import {kits} from '../../broadcast-uniforms.mjs';

const tilt=.61, vertical=Math.sqrt(1-tilt*tilt);
const depth=y=>(y-260)/tilt;
const wall=x=>120+137*((x-360)/342)**2;
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
function texture(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 paint(c.getContext('2d'));
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
 return map;
}
function turf(c){
 c.scale(2,2);
 function fill(d,color,stroke,width=1){
  const p=new Path2D(d);
  if(color){c.fillStyle=color;c.fill(p)}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
 }
 const grass=c.createLinearGradient(0,125,0,520);
 grass.addColorStop(0,'#488640');grass.addColorStop(.6,'#377d42');grass.addColorStop(1,'#205c3c');
 c.fillStyle=grass;c.fillRect(0,0,720,520);
 for(let i=-600;i<950;i+=57){
  fill('M'+i+' 0l350 520h28L'+(i+28)+' 0Z','#d2f78919');
  fill('M'+i+' 0l-350 520h28L'+(i+28)+' 0Z','#032e2010');
 }
 fill('M0 220Q360 -38 720 220V277Q360 9 0 277Z','#aa7044');
 fill('M0 301L360 516 720 301V520H0Z','#174d35');
 fill('M0 301L360 516 720 301',null,'#af764a',12);
 fill('M360 466L237 391Q360 250 483 391Z','#c28250');
 fill('M360 449L281 400 360 359 439 400Z','#377b3d');
 fill('M360 449L281 400 360 359 439 400Z',null,'#8f5939',1);
 for(const [x,y,r] of [[360,466,22],[360,401,17],[360,342,14],[253,400,14],[467,400,14]]){
  c.beginPath();c.ellipse(x,y,r,r*tilt,0,0,Math.PI*2);c.fillStyle='#cc8b56';c.fill();
 }
 let seed=14;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let i=0;i<215000;i++){
  c.fillStyle=rand()>.5?'#fffad51d':'#061c1c1c';
  c.fillRect(rand()*720,115+rand()*405,.5+rand(),.55);
 }
 fill('M18 257L360 466 702 257M405 446L462 411M349 459h6v13h-6ZM365 459h6v13h-6Z',null,'#fff6de',1.45);
 fill('M355 463H365V466L360 470 355 466Z','#fff');
 fill('M184 385L240 420 231 425 175 390ZM536 385L480 420 489 425 545 390Z',null,'#fff8dcaa');
}
function stadium(scene,venue){
 const field=new T.Mesh(new T.PlaneGeometry(720,520/tilt),new T.MeshBasicMaterial({
  map:texture(1440,1040,c=>{

   turf(c);
   c.globalCompositeOperation='destination-in';
   c.fill(new Path2D('M0 272Q360 -32 720 272V520H0Z'));
  }),alphaTest:.5}));
 field.rotation.x=-Math.PI/2;scene.add(field);
 const points=[],uv=[],indices=[];
 for(let i=0;i<=96;i++){
  const x=i*7.5,z=depth(wall(x));
  points.push(x-360,0,z,x-360,20,z);uv.push(i/96,0,i/96,1);
  const j=i*2;if(i)indices.push(j-2,j,j+1,j-2,j+1,j-1);
 }
 const fence=new T.BufferGeometry();fence.setAttribute('position',new T.Float32BufferAttribute(points,3));
 fence.setAttribute('uv',new T.Float32BufferAttribute(uv,2));fence.setIndex(indices);
 const map=texture(2160,60,c=>{
  c.fillStyle='#123443';c.fillRect(0,0,2160,60);
  for(let i=0;i<2160;i+=24){c.fillStyle='#ffffff19';c.fillRect(i,0,1,60)}
  c.fillStyle=venue.color;c.fillRect(0,6,2160,7);
  c.fillStyle='#ffd247';c.fillRect(0,0,2160,6);
  c.textAlign='center';c.fillStyle='#fff4cf';c.font='bold 32px sans-serif';
  for(const [x,name] of [[90,'100'],[410,'BASEBALL EMPIRE'],[790,'KPBL'],[1080,'120'],[1370,'KPBL'],[1750,'BASEBALL EMPIRE'],[2070,'100']])c.fillText(name,x,47);
 });
 scene.add(new T.Mesh(fence,new T.MeshBasicMaterial({map,side:T.DoubleSide})));
}
export function createPark(root,venue){
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 // Three sets display:block inline on auto-created canvases. Leave visibility
 // entirely to the replay view, including the first pitch after a field play.
 const canvas=renderer.domElement;
 canvas.style.removeProperty('display');
 canvas.className='be-park3d';canvas.setAttribute('aria-hidden','true');
 root.querySelector('.be-stadium-scene').append(canvas);
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-360,360,260,-260,1,2800);
 camera.position.set(0,tilt*1200,vertical*1200);camera.lookAt(0,0,0);
 const close=new T.PerspectiveCamera(38,720/520,1,2200);
 scene.add(new T.HemisphereLight(0xfffaff,0xc8dbbc,1.65));
 const sun=new T.DirectionalLight(0xffedc8,2.1);sun.position.set(-220,440,140);scene.add(sun);
 stadium(scene,venue);
 const mat=new T.MeshStandardMaterial({roughness:.78});
 const ball=new T.InstancedMesh(new T.SphereGeometry(1,12,9),mat,800);
 const box=new T.InstancedMesh(new T.BoxGeometry(),mat,300);
 const tube=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,10),mat,700);
 const batches=[ball,box,tube],tmp=new T.Object3D(),color=new T.Color(),up=new T.Vector3(0,1,0);
 for(const b of batches){b.frustumCulled=false;b.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(b)}
 function part(b,tint,x,y,z,w,h,d,yaw=0){
  tmp.position.set(x,y,z);tmp.rotation.set(0,yaw,0);tmp.scale.set(w,h,d);stamp(b,tint);
 }
 function stamp(b,tint){
  tmp.updateMatrix();b.setMatrixAt(b.count,tmp.matrix);b.setColorAt(b.count++,color.set(tint));
 }
 function limb(a,b,r,tint){
  const v=b.clone().sub(a);tmp.position.copy(a).lerp(b,.5);tmp.scale.set(r,v.length(),r);
  tmp.quaternion.setFromUnitVectors(up,v.normalize());stamp(tube,tint);
 }
 const history=new Map();
 function player(x,z,kit,yaw,phase,run,pose,scale=1){
  const [shirt,pants,cap]=kit;
  const ump=pose==='ump',crouch=pose==='scoop'||pose==='catcher',armUp=pose==='throw';
  const bend=crouch?5:run*1.4,bob=Math.abs(Math.sin(phase))*run*1.3;
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  const v=(a,h,b)=>new T.Vector3(x+scale*(a*cos+b*sin),h*scale,z+scale*(b*cos-a*sin));
  const oval=(col,p,w,h,d)=>part(ball,col,p.x,p.y,p.z,w*scale,h*scale,d*scale,yaw);
  const skin='#db9465',shoe='#142332',waist=13-bend+bob,lean=crouch?5:1+run*2;
  oval('#183f2a',v(2,.12,1),8,.22,5);
  oval(pants,v(0,waist-1,0),4.4,3.2,3.6);
  oval(shirt,v(0,waist+4,lean*.55),5.2,6.5,3.9);
  oval(cap,v(0,waist,0),4.6,1.1,3.8);
  oval(skin,v(0,waist+12,lean),3.4,4.1,3.4);
  oval(cap,v(0,waist+14,lean),4,2.7,4);
  oval(cap,v(0,waist+13.4,lean+3),3.7,.55,3);
  for(const k of [-1,1]){
   const stride=Math.sin(phase)*k*run,foot=v(k*(4-run),1.4+Math.max(0,-k*Math.cos(phase))*run*5,stride*7);
   const knee=v(k*(3.5+(crouch?2:0)),waist*.53+Math.max(0,stride)*3,2+stride*3+(crouch?3:0));
   limb(v(k*2.1,waist-1,0),knee,2.3*scale,pants);oval(pants,knee,2.3,2.3,2.3);
   limb(knee,foot,1.7*scale,pants);oval(shoe,foot,2,1.25,3);
   const gesture=pose==='bench'&&!run&&Math.sin(phase*.16+k)>.32;
   const shoulder=v(k*4,waist+7,lean),high=armUp&&k===1||pose==='reach'&&k===-1||gesture;
   const elbow=v(k*(ump?10:6),waist+(high?9:ump?7:3),lean-stride*4);
   const hand=v(k*(ump?15:5),gesture?waist+10:high?waist+15:ump?waist+6:crouch?3:waist+2+run*3,lean+(gesture?10:ump?1:high?2:5)-stride*6);
   limb(shoulder,elbow,2.1*scale,shirt);oval(shirt,shoulder,2.2,2.3,2.2);
   limb(elbow,hand,1.42*scale,cap);oval(skin,hand,1.6,1.6,1.6);
   if(k===-1&&!ump&&pose!=='runner'&&pose!=='bench')oval('#854324',hand,3.2,3.7,2.5);
   if(scale>1.15){
    oval(skin,v(k*3.25,waist+11.8,lean),.65,.95,.72);
    limb(shoulder.clone().lerp(elbow,.68),shoulder.clone().lerp(elbow,.85),2.2*scale,cap);
    limb(v(k*4.56,waist-1,0),knee.clone().add(v(k*2,0,0).sub(v(0,0,0))),.25*scale,cap);
   }
   oval('#382524',v(k*1.35,waist+12,lean+3.1),.35,.42,.3);
  }
  if(scale>1.15){
   oval(cap,v(0,waist+9,lean),2.8,.9,2.8);
   oval('#c9784d',v(0,waist+11.5,lean+3.3),.55,.55,.65);
   oval('#723929',v(0,waist+10.3,lean+3),.85,.22,.3);
   oval('#f9e7c2',v(0,waist+15,lean+3.92),.95,.85,.24);
   for(let j=2;j<9;j+=2)oval(cap,v(0,waist+j,lean*.55+3.92),.3,.3,.32);
  }
  if(pose==='catcher')oval(cap,v(0,waist+4,lean+2),4.5,5,1.4);
 }
 const sceneNode=root.querySelector('.be-stadium-scene');
 const translate=node=>node.transform.baseVal.getItem(0).matrix;
 const officials=['#212538','#455168','#0d111d'];
 function draw(cut=null){
  if(root.dataset.view!=='field'&&cut==null)return;
  const width=Math.min(1536,Math.max(880,Math.round(sceneNode.clientWidth*devicePixelRatio)));
  if(canvas.width!==width)renderer.setSize(width,Math.round(width*520/720),false);
  const home=kits[root.dataset.homeKit]||kits[0],away=kits[root.dataset.awayKit]||kits[1];
  const runKit=root.dataset.batting==='home'?home:away,defKit=runKit===home?away:home;
  for(const b of batches)b.count=0;
  for(const k of [-1,1]){
   part(tube,'#ffcb22',342*k,28,depth(257),1.35,56,1.35);
   part(box,'#fff6e2',107.25*k,1,depth(400.35),11,2,11,Math.PI/4);
  }
  part(box,'#fff6e2',0,1,depth(341.85),11,2,11,Math.PI/4);
  part(ball,'#c98552',0,.2,depth(401),17,2,17);
  part(box,'#fff6e2',0,2,depth(401),10,1,2);
  if(cut!=null){
   const approach=smooth(cut/.72),rush=1-smooth((cut-.46)/.26);
   close.position.set(54-98*cut,126-52*approach,depth(420)+360-180*approach);
   close.lookAt(0,14,depth(420));
   for(const k of [-1,1]){
    for(let i=0;i<10;i++){
     const row=Math.floor(i/4),lane=i%4;
     const t=smooth((cut-row*.055)/.68);
     const x=k*(19+row*22+5*Math.sin(i*2.4+k)+(1-t)*(155+row*28)+4*Math.sin(i+cut*10));
     const z=depth(420)+(lane-1.5)*24+row*7+(1-t)*65+Math.sin(i*14+k)*6;
     player(x,z,k<0?away:home,-k*1.42+Math.sin(i*2.3)*.31,cut*42+i,Math.max(rush,1-t),'bench',1.25);
    }
   }
   for(const k of [-1,1])player(0,depth(420)+k*(19+70*(1-approach)),officials,k===1?Math.PI:0,cut*36,rush,'ump',1.3);
  }else{
   const nodes=root.querySelectorAll('[data-fielder],[data-runner-id]');
   const live=new Set(nodes);
   for(const old of history.keys())if(!live.has(old))history.delete(old);
   for(const node of nodes){
    if(node.style.opacity==='0'||!node.transform.baseVal.numberOfItems)continue;
    const pos=node.dataset.fielder,runner=!pos,m=translate(node);
    const body=node.querySelector('.be-fielder-body');
    const offset=body?.transform.baseVal.numberOfItems?translate(body):null;
    const x=runner?(m.e-360)*.65:m.e-360+(offset?.e||0);
    const y=runner?466+(m.f-466)*.65:m.f+(offset?.f||0),z=depth(y);
    const prev=history.get(node),dx=x-(prev?.x??x),dz=z-(prev?.z??z),dist=Math.hypot(dx,dz);
    const stride=(prev?.stride||0)+dist*.28;
    const run=dist>.025&&dist<50?1:0;
    const yaw=run?Math.atan2(dx,dz):runner?-Math.PI/2:Math.atan2(-x,depth(466)-z);
    const throwing=node.classList.contains('be-fielder-throwing');
    const gathered=node.classList.contains('be-fielder-gathered');
    const pose=runner?'runner':throwing?'throw':gathered&&node.dataset.handling==='air-catch'?'reach':gathered&&node.dataset.handling==='ground-pickup'?'scoop':pos==='C'?'catcher':'ready';
    const size=.55+.14*clamp((y-170)/300);
    part(tube,runner?'#ff7a17':gathered?'#1bf5dd':'#2e9aff',x,.17,z,11*size,.28,11*size);
    player(x,z,runner?runKit:defKit,yaw,stride,run,pose,size);
    history.set(node,{x,z,stride});
   }
   const point=root.querySelector('.be-flying-ball')?._fieldPoint;
   if(point){
    const h=point.lift||0,x=point.x-360,z=depth(point.y+h);
    part(ball,'#203e26',x,.4,z,4,.3,4);
    part(ball,'#fffef4',x,4+h/vertical,z,3.8,3.8,3.8);
   }
  }
  for(const b of batches){b.instanceMatrix.needsUpdate=true;b.instanceColor.needsUpdate=true}
  renderer.render(scene,cut==null?camera:close);root.dataset.park='3d';
 }
 canvas.addEventListener('webglcontextlost',()=>{delete root.dataset.park});
 return {draw,dispose(){
  scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.map?.dispose();obj.material?.dispose();if(obj.isInstancedMesh)obj.dispose()});
  renderer.dispose();canvas.remove();history.clear();
 }};
}
